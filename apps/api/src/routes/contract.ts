import { BLOCKLIST_LIMITS, SCHEDULE_LIMITS, TERMS } from "@repo/config";
import {
  activeLockdown,
  type ContractChange,
  type ContractTerms,
  type CoreEvent,
  cancelChange,
  cancelRestDay,
  changeProtectedBlocks,
  dayAt,
  dayFor,
  editTerms,
  effectiveTerms,
  type Instant,
  isBefore,
  isValidDate,
  type LocalTime,
  localDate,
  pendingChanges,
  projectedTerms,
  type Result,
  requestRestDay,
  requestSickDay,
  requestTimezoneChange,
  splitOvernight,
  startLockdown,
  studyDomains,
  type TermsEdit,
  timezoneAt,
  type Weekday,
} from "@repo/core";
import { Hostname } from "@repo/playbooks";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { AuthVariables } from "../auth";
import { checkPlan } from "../contract/feasibility";
import type { LoadedTerms, TermsPatch, TermsStore } from "../contract/terms-store";
import { parseGoal } from "../jobs/contract-state";
import type { WorkDeps } from "../work/deps";
import { workPatch } from "../work/state";

export type ContractDeps = { terms: TermsStore; tasks: WorkDeps; allowedOrigin: string };
type C = Context<{ Variables: AuthVariables }>;

const TRIES = 3;
/** "HH:mm" shape only; core decides which times are valid (QUOTA-17). */
const Time = z
  .string()
  .regex(/^\d\d:\d\d$/)
  .transform((s) => s as LocalTime);
const Range = z.strictObject({
  weekday: z
    .number()
    .int()
    .min(1)
    .max(7)
    .transform((n) => n as Weekday),
  start: Time,
  end: Time,
});
const sites = (max: number) =>
  z
    .array(z.string().trim().toLowerCase().pipe(Hostname))
    .max(max)
    .transform((list) => [...new Set(list)]);
const Version = z.string().max(64);
const EditBody = z.strictObject({
  version: Version,
  terms: z.strictObject({
    /** Null for a new window. */
    schedule: z.array(Range.extend({ id: z.uuid().nullable() })).max(SCHEDULE_LIMITS.MAX_WINDOWS),
    tasksPerHour: z.number(),
    deadline: z.string().max(10),
    budgetMin: z.number(),
    blockMode: z.enum(["blacklist", "whitelist"]),
    blacklist: sites(TERMS.MAX_SITES),
    whitelist: sites(BLOCKLIST_LIMITS.MAX_WHITELIST),
  }),
});
const ProtectedBody = z.strictObject({
  version: Version,
  protectedBlocks: z
    .array(Range.extend({ label: z.string().trim().max(SCHEDULE_LIMITS.MAX_LABEL).nullable() }))
    .max(SCHEDULE_LIMITS.MAX_PROTECTED),
});
const RestBody = z.strictObject({ date: z.string().refine(isValidDate) });
/** Sent with the code of the preview that the user read (TERM-03). */
const SendBody = EditBody.extend({ preview: z.string().max(64) });
const LockdownBody = z.strictObject({ hours: z.number() });
const TimezoneBody = z.strictObject({ timezone: z.string().max(64) });
const Id = z.uuid();

const editable = (t: ContractTerms): TermsEdit => ({
  schedule: t.schedule,
  tasksPerHour: t.tasksPerHour,
  deadline: t.deadline,
  budgetMin: t.budgetMin,
  blockMode: t.blockMode,
  blacklist: t.blacklist,
  whitelist: t.whitelist,
});
const zoneOf = ({ setup: { timezone } }: LoadedTerms, at: Instant) =>
  timezoneAt(timezone.base, timezone.changes, at);
const changeInput = (loaded: LoadedTerms, now: Instant) => ({
  ...loaded.setup.terms,
  protectedBlocks: loaded.protectedBlocks,
  tz: zoneOf(loaded, now),
});

async function digest(value: unknown): Promise<string> {
  const text = new TextEncoder().encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest("SHA-256", text);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** TERM-02: names what an edit starts from. */
const versionOf = (loaded: LoadedTerms): Promise<string> =>
  digest([editable(projectedTerms(loaded.setup.terms)), loaded.protectedBlocks]);

/**
 * TERM-03: names what a preview promised. Changes of the blocking group count from the second they
 * are sent, so only their kind tells whether that is now or in three days.
 */
function previewOf(version: string, loaded: LoadedTerms, changes: ContractChange[]) {
  const known = projectedTerms(loaded.setup.terms).schedule.map((w) => w.id);
  // A new window gets another id each time it is asked about.
  const named = (op: ContractChange["ops"][number]) =>
    op.op === "setWindow" && !known.includes(op.window.id)
      ? { ...op, window: { ...op.window, id: null } }
      : op;
  return digest([
    version,
    changes.map((c) => [
      c.group,
      c.kind,
      c.ops.map(named),
      c.group === "schedule" ? c.effectiveAt : null,
    ]),
  ]);
}

/** What the terms would mean for the goal and for the user's own material (TERM-03). */
const consequences = (loaded: LoadedTerms, terms: ContractTerms, now: Instant) => ({
  check: checkPlan(loaded, terms, { now, tz: zoneOf(loaded, now) }),
  blockedStudyDomains: studyDomains(loaded.studyDomains, terms.blacklist).blocked,
});

/** Why no sick day can be taken now; null if one can. The tasks do not matter for that. */
function sickDayBlock({ days, setup }: LoadedTerms, now: Instant): string | null {
  const today = days.find((d) => d.date === dayAt(now, days)?.date);
  if (today === undefined) return "NOT_TODAY";
  const { restDays } = setup;
  const out = requestSickDay({ restDays, today, tasks: [], sessions: [], discipline: [] }, now);
  return out.ok ? null : out.code;
}

/** TERM-01. */
async function viewOf(loaded: LoadedTerms, now: Instant) {
  const { terms, timezone, restDays } = loaded.setup;
  const tz = zoneOf(loaded, now);
  const edited = projectedTerms(terms);
  const lockdown = activeLockdown(loaded.lockdowns, now);
  const next = timezone.changes.find((c) => isBefore(now, c.effectiveAt));
  return {
    now,
    tz,
    version: await versionOf(loaded),
    goal: parseGoal(terms.base.goal),
    inForce: editable(effectiveTerms(terms.base, terms.changes, now)),
    edited: editable(edited),
    pending: pendingChanges(terms.changes, now).map(({ id, group, kind, ops, effectiveAt }) => ({
      id,
      group,
      kind,
      ops,
      effectiveAt,
      cancellable: kind === "relax",
    })),
    ...consequences(loaded, edited, now),
    protectedBlocks: loaded.protectedBlocks,
    restDays: restDays
      .filter((r) => r.status === "approved" && r.date >= localDate(now, tz))
      .map(({ id, date, kind }) => ({
        id,
        date,
        kind,
        cancellable: cancelRestDay({ restDays, tz, days: loaded.days }, id ?? "", now).ok,
      })),
    sickDay: sickDayBlock(loaded, now),
    lockdown: lockdown === null ? null : { kind: lockdown.kind, endsAt: lockdown.endsAt },
    nextZone: next === undefined ? null : { tz: next.toTz, effectiveAt: next.effectiveAt },
  };
}

type Decision = Result<{ patch: TermsPatch; events: CoreEvent[] }, string>;
const refuse = (code: string): Decision => ({ ok: false, code });
const added = <T>(before: T[], after: T[]) => after.filter((x) => !before.includes(x));

/** Rules-spec §25. Only a signed-in user gets here, never a device (EXT-02, TERM-09). */
export function contractRoutes({ terms: store, tasks, allowedOrigin }: ContractDeps) {
  const { now, emit, work } = tasks;

  async function show(userId: string) {
    const at = now();
    const loaded = await store.loadTerms(userId, at);
    return Response.json({ contract: loaded === null ? null : await viewOf(loaded, at) });
  }

  /** TERM-09: core decides again if something else was stored in between. */
  async function change(
    c: C,
    decide: (loaded: LoadedTerms, at: Instant) => Decision | Promise<Decision>,
  ) {
    const userId = c.get("userId");
    for (let i = 0; i < TRIES; i++) {
      const at = now();
      const loaded = await store.loadTerms(userId, at);
      if (loaded === null) return c.json({ error: "NO_CONTRACT" }, 409);
      const decision = await decide(loaded, at);
      if (!decision.ok) return c.json({ error: decision.code }, 409);
      const { patch, events } = decision.value;
      if (await store.saveTerms(loaded.contractId, loaded.revision, patch)) {
        if (events.length > 0) emit(loaded.contractId, events);
        return show(userId);
      }
    }
    return c.json({ error: "TRY_AGAIN" }, 503);
  }

  /** TERM-02 to TERM-07: the change records that an edited form stands for. */
  async function decideEdit(
    c: C,
    { version, terms }: z.output<typeof EditBody>,
    loaded: LoadedTerms,
    at: Instant,
  ) {
    if (version !== (await versionOf(loaded)))
      return { ok: false, code: "CONTRACT_CHANGED" } as const;
    const known = projectedTerms(loaded.setup.terms).schedule.map((w) => w.id);
    const ids = terms.schedule.flatMap((w) => w.id ?? []);
    if (new Set(ids).size !== ids.length || ids.some((id) => !known.includes(id)))
      return { ok: false, code: "CONTRACT_CHANGED" } as const;
    const schedule = terms.schedule.map((w) => ({ ...w, id: w.id ?? crypto.randomUUID() }));
    // The app's own addresses must stay reachable (ENF-15).
    const appHosts = [new URL(allowedOrigin).hostname, new URL(c.req.url).hostname];
    return editTerms(changeInput(loaded, at), { ...terms, schedule }, { appHosts }, at);
  }

  const invalid = (c: C) => c.json({ error: "INVALID_BODY" }, 400);
  const read = async <T extends z.ZodType>(c: C, schema: T) =>
    schema.safeParse(await c.req.json().catch(() => undefined));

  return new Hono<{ Variables: AuthVariables }>()
    .get("/", (c) => show(c.get("userId")))
    .post("/changes/preview", async (c) => {
      const body = await read(c, EditBody);
      if (!body.success) return invalid(c);
      const at = now();
      const loaded = await store.loadTerms(c.get("userId"), at);
      if (loaded === null) return c.json({ error: "NO_CONTRACT" }, 409);
      const out = await decideEdit(c, body.data, loaded, at);
      if (!out.ok) return c.json({ error: out.code }, 409);
      const { base, changes } = loaded.setup.terms;
      const { state } = out.value;
      const created = added(changes, state);
      return c.json({
        now: at,
        preview: await previewOf(body.data.version, loaded, created),
        changes: created.map(({ group, kind, ops, effectiveAt }) => ({
          group,
          kind,
          ops,
          effectiveAt,
        })),
        ...consequences(loaded, projectedTerms({ base, changes: state }), at),
      });
    })
    .post("/changes", async (c) => {
      const body = await read(c, SendBody);
      if (!body.success) return invalid(c);
      return change(c, async (loaded, at) => {
        const out = await decideEdit(c, body.data, loaded, at);
        if (!out.ok) return out;
        const { state, events } = out.value;
        const changes = added(loaded.setup.terms.changes, state);
        if (body.data.preview !== (await previewOf(body.data.version, loaded, changes)))
          return refuse("PREVIEW_STALE");
        return { ok: true, value: { patch: { changes }, events } };
      });
    })
    .delete("/changes/:id", async (c) => {
      const id = Id.safeParse(c.req.param("id"));
      if (!id.success) return invalid(c);
      return change(c, (loaded, at) => {
        const out = cancelChange(changeInput(loaded, at), id.data, at);
        if (!out.ok) return out;
        const { events } = out.value;
        return { ok: true, value: { patch: { cancelChange: { id: id.data, at } }, events } };
      });
    })
    .put("/protected", async (c) => {
      const body = await read(c, ProtectedBody);
      if (!body.success) return invalid(c);
      const split = splitOvernight(body.data.protectedBlocks);
      if (!split.ok) return c.json({ error: split.code }, 409);
      return change(c, async (loaded, at) => {
        if (body.data.version !== (await versionOf(loaded))) return refuse("CONTRACT_CHANGED");
        const out = changeProtectedBlocks(changeInput(loaded, at), split.value, at);
        if (!out.ok) return out;
        const { events } = out.value;
        return { ok: true, value: { patch: { protectedBlocks: split.value }, events } };
      });
    })
    .post("/rest-days", async (c) => {
      const body = await read(c, RestBody);
      if (!body.success) return invalid(c);
      return change(c, (loaded, at) => {
        const { restDays } = loaded.setup;
        const out = requestRestDay({ restDays, tz: zoneOf(loaded, at) }, body.data.date, at);
        if (!out.ok) return out;
        const { state, events } = out.value;
        return { ok: true, value: { patch: { restDays: added(restDays, state) }, events } };
      });
    })
    .delete("/rest-days/:id", async (c) => {
      const id = Id.safeParse(c.req.param("id"));
      if (!id.success) return invalid(c);
      return change(c, (loaded, at) => {
        const { restDays } = loaded.setup;
        const out = cancelRestDay(
          { restDays, tz: zoneOf(loaded, at), days: loaded.days },
          id.data,
          at,
        );
        if (!out.ok) return out;
        const { events } = out.value;
        return { ok: true, value: { patch: { cancelRestDay: id.data }, events } };
      });
    })
    .post("/sick-day", async (c) => {
      const userId = c.get("userId");
      for (let i = 0; i < TRIES; i++) {
        const loaded = await work.loadWork(userId);
        if (loaded === null) return c.json({ error: "NO_CONTRACT" }, 409);
        const at = now();
        const { days, setup, state: before } = loaded;
        const today = days.find((d) => d.date === dayAt(at, days)?.date);
        if (today === undefined) return c.json({ error: "NOT_TODAY" }, 409);
        const { restDays } = setup;
        const { tasks: list, sessions } = before;
        const out = requestSickDay({ restDays, today, tasks: list, sessions, discipline: [] }, at);
        if (!out.ok) return c.json({ error: out.code }, 409);
        const { state, events } = out.value;
        const { date, quota, windows } = state.today;
        const after = { ...before, tasks: state.tasks, sessions: state.sessions };
        const patch: TermsPatch = {
          restDays: added(restDays, state.restDays),
          sick: {
            work: workPatch(before, after, {}),
            day: { date, quota, windows },
            discipline: state.discipline,
          },
        };
        if (await store.saveTerms(loaded.contractId, loaded.revision, patch)) {
          emit(loaded.contractId, events);
          return show(userId);
        }
      }
      return c.json({ error: "TRY_AGAIN" }, 503);
    })
    .post("/lockdowns", async (c) => {
      const body = await read(c, LockdownBody);
      if (!body.success) return invalid(c);
      return change(c, ({ lockdowns }, at) => {
        const out = startLockdown(lockdowns, body.data.hours, at);
        if (!out.ok) return out;
        const { state, events } = out.value;
        return { ok: true, value: { patch: { lockdowns: added(lockdowns, state) }, events } };
      });
    })
    .post("/timezone", async (c) => {
      const body = await read(c, TimezoneBody);
      if (!body.success) return invalid(c);
      return change(c, ({ setup: { timezone }, days }, at) => {
        const today = dayFor(at, days);
        if (today === null) return refuse("NOT_TODAY");
        const { base: baseTz, changes } = timezone;
        const out = requestTimezoneChange({ baseTz, changes, today }, body.data.timezone, at);
        if (!out.ok) return out;
        const [change] = added(changes, out.value.state);
        if (change === undefined) throw new Error("no time zone changed");
        return { ok: true, value: { patch: { timezone: change }, events: out.value.events } };
      });
    });
}
