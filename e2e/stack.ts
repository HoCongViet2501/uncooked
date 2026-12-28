import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const ROOT = join(import.meta.dirname, "..");
export const APP = "http://localhost:5173";
export const API = "http://localhost:8787";
export const OUTSIDE_PORT = 4319;

const Status = z.looseObject({
  API_URL: z.url(),
  ANON_KEY: z.string(),
  SERVICE_ROLE_KEY: z.string(),
});
/** Addresses and keys of the local Supabase, which has to run already. The keys are never printed. */
export function supabase() {
  const args = ["status", "--output", "json"];
  return Status.parse(
    JSON.parse(execFileSync("supabase", args, { cwd: ROOT, encoding: "utf8", stdio: "pipe" })),
  );
}

/** SQL as the owner of the local database. */
export function sql(query: string): string {
  const psql = ["psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1", "-c", query];
  return execFileSync("docker", ["exec", "-i", "supabase_db_uncooked", ...psql], {
    encoding: "utf8",
  }).trim();
}

/** The schedules of the real Worker, by what they are for. */
const CRON = {
  tick: "*/5 * * * *",
  grading: "2-57/5 * * * *",
  hourly: "7 * * * *",
  daily: "15 19 * * *",
} as const;
const wrangler = readFileSync(join(ROOT, "apps/api/wrangler.toml"), "utf8");
export async function runCron(name: keyof typeof CRON): Promise<void> {
  if (!wrangler.includes(`"${CRON[name]}"`)) throw new Error(`${name} is not in wrangler.toml`);
  const cron = encodeURIComponent(CRON[name]);
  const res = await fetch(`${API}/cdn-cgi/handler/scheduled?cron=${cron}`);
  if (!res.ok) throw new Error(`cron ${name}: HTTP ${res.status}`);
}

const DAY_JUMP = 1000;
/**
 * Lets whole days pass for one user: everything stored about them moves into the past. The clocks of
 * the server, the browser and Postgres stay as they are. Two steps, so that no two rows of a unique
 * key meet on the way.
 */
export function daysPass(userId: string, days: number): void {
  if (!/^[0-9a-f-]{36}$/.test(userId) || !Number.isInteger(days)) throw new Error("bad input");
  const move = (by: number) => `
    for r in select c.table_name, string_agg(format('%1$I = %1$I + %2$L::interval', c.column_name, '${by} days'), ', ') as sets
      from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.data_type in ('date', 'timestamp with time zone')
        and exists (select 1 from information_schema.columns u where u.table_schema = 'public'
          and u.table_name = c.table_name and u.column_name = 'user_id')
      group by c.table_name
    loop execute format('update public.%I set %s where user_id = %L', r.table_name, r.sets, '${userId}'); end loop;`;
  sql(`do $$ declare r record; begin ${move(-DAY_JUMP)} ${move(DAY_JUMP - days)}
    update public.day_plans d set windows = (select coalesce(jsonb_agg(w || jsonb_build_object(
        'startsAt', (w ->> 'startsAt')::timestamptz - interval '${days} days',
        'endsAt', (w ->> 'endsAt')::timestamptz - interval '${days} days') order by n), '[]')
      from jsonb_array_elements(d.windows) with ordinality x(w, n)) where d.user_id = '${userId}';
  end $$`);
}

/**
 * The crons work on the whole database, so the run needs one without other contracts in force. In CI
 * the seed goes away; on a developer's machine nothing of others is touched without a yes.
 */
export function clearTheWay(email: string): void {
  if (process.env.GITHUB_ACTIONS === "true") {
    sql("delete from auth.users");
    return;
  }
  sql(`delete from auth.users where email = '${email}'`);
  const others = sql("select count(*) from public.contracts where status = 'active'");
  if (others !== "0" && process.env.E2E_SHARED_DB !== "1")
    throw new Error(
      `${others} other active contracts are in the local database. The crons of this run would settle their days and could end them. Set E2E_SHARED_DB=1 to run anyway.`,
    );
}
/** Takes the invented problems out of the pool that all plans share. */
export function forgetProblems(): void {
  sql(
    "delete from public.pool_candidates where source = 'leetcode_pool' and id ~ '^problem-[0-9]+$'",
  );
}

/** Puts a file where the app keeps those of a user. */
export async function putFile(bucket: string, path: string, type: string): Promise<void> {
  const { API_URL, SERVICE_ROLE_KEY } = supabase();
  const res = await fetch(`${API_URL}/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, "Content-Type": type },
    body: "a file",
  });
  if (!res.ok) throw new Error(`upload: HTTP ${res.status}`);
}

const HOUR_MS = 3_600_000;
/** Zones without daylight saving time, by their distance to UTC in hours. */
const ZONES: Record<number, string> = {
  [-11]: "Pacific/Pago_Pago",
  [-10]: "Pacific/Honolulu",
  [-9]: "Pacific/Gambier",
  [-8]: "Pacific/Pitcairn",
  [-7]: "America/Phoenix",
  [-6]: "America/Costa_Rica",
  [-5]: "America/Bogota",
  [-4]: "America/Puerto_Rico",
  [-3]: "America/Fortaleza",
  [-2]: "America/Noronha",
  [-1]: "Atlantic/Cape_Verde",
  0: "Africa/Abidjan",
  1: "Africa/Lagos",
  2: "Africa/Maputo",
  3: "Africa/Nairobi",
  4: "Asia/Dubai",
  5: "Asia/Tashkent",
  6: "Asia/Dhaka",
  // Not Asia/Ho_Chi_Minh: Chrome reports that one by its old name (TZ-03).
  7: "Asia/Bangkok",
  8: "Asia/Singapore",
  9: "Asia/Tokyo",
  10: "Australia/Brisbane",
  11: "Pacific/Guadalcanal",
  12: "Pacific/Tarawa",
};
/** A zone in which it is between 11:00 and 12:00 now, whenever the tests run. */
export function lateMorningZone(now = new Date()) {
  const offset = 11 - now.getUTCHours();
  const hours = offset < -11 ? offset + 24 : offset;
  const zone = ZONES[hours];
  if (zone === undefined) throw new Error(`no zone for ${hours}`);
  // 1 is Monday.
  const weekday = new Date(now.getTime() + hours * HOUR_MS).getUTCDay() || 7;
  return { zone, weekday };
}
