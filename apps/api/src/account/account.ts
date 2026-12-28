import { ACCOUNT, LOCALES } from "@repo/config";
import { addHours, type Instant, isConfirmPhrase } from "@repo/core";
import { deletePhrase } from "@repo/voice";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthVariables } from "../auth";
import { reasonOf } from "../jobs/reason";
import type { ServiceClient } from "../store";
import type { WorkDeps } from "../work/deps";

const Files = z.array(z.object({ bucket: z.enum(["materials", "submissions"]), path: z.string() }));
export type StoredFile = z.output<typeof Files>[number];

export type AccountStore = {
  /** At most ACCOUNT.FILES_BATCH; what is left becomes an orphan (ACC-04). */
  filesOf(userId: string): Promise<StoredFile[]>;
  /** Files from before `before` that no row points to. */
  orphans(before: Instant): Promise<StoredFile[]>;
  remove(files: StoredFile[]): Promise<void>;
  /** Every row about the user goes too. No error if there is no such user any more. */
  deleteUser(userId: string): Promise<void>;
};
export type AccountDeps = { accounts: AccountStore; tasks: Pick<WorkDeps, "log"> };

const DeleteBody = z.strictObject({ phrase: z.string().max(100) });

/** Under /account, for a signed-in user in any state (ACC-01): no profile and no contract needed. */
export function accountRoutes({ accounts, tasks: { log } }: AccountDeps) {
  return new Hono<{ Variables: AuthVariables }>().post("/delete", async (c) => {
    const body = DeleteBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
    if (!isConfirmPhrase(body.data.phrase, LOCALES.map(deletePhrase)))
      return c.json({ error: "PHRASE_MISMATCH" }, 409);
    const userId = c.get("userId");
    // The daily job removes what this one cannot list or remove (ACC-04).
    const failed = (error: unknown) =>
      log("cleanup failed", { part: "account", reason: reasonOf(error) });
    const files = await accounts.filesOf(userId).catch((error) => {
      failed(error);
      return [];
    });
    await accounts.deleteUser(userId);
    await accounts.remove(files).catch(failed);
    return c.json({ deleted: true });
  });
}

/** ACC-04: files of deleted accounts, and uploads that were never handed in. */
export async function removeOrphans(deps: {
  accounts: AccountStore;
  now: () => Instant;
  log: WorkDeps["log"];
}): Promise<void> {
  const { accounts, now, log } = deps;
  try {
    const files = await accounts.orphans(addHours(now(), -ACCOUNT.ORPHAN_AFTER_H));
    await accounts.remove(files);
    // A full batch means that more are waiting for the next day.
    if (files.length > 0) log("orphans removed", { files: files.length });
  } catch (error) {
    log("cleanup failed", { part: "orphans", reason: reasonOf(error) });
  }
}

export function supabaseAccountStore(db: ServiceClient): AccountStore {
  return {
    async filesOf(userId) {
      const { data, error } = await db.rpc("user_files", {
        p_user_id: userId,
        p_limit: ACCOUNT.FILES_BATCH,
      });
      if (error) throw error;
      return Files.parse(data);
    },
    async orphans(before) {
      const { data, error } = await db.rpc("orphan_files", {
        p_before: before,
        p_limit: ACCOUNT.FILES_BATCH,
      });
      if (error) throw error;
      return Files.parse(data);
    },
    async remove(files) {
      const failures: unknown[] = [];
      for (const bucket of ["materials", "submissions"] as const) {
        const paths = files.filter((f) => f.bucket === bucket).map((f) => f.path);
        if (paths.length === 0) continue;
        const { error } = await db.storage.from(bucket).remove(paths);
        // One bucket must not keep the other from being cleaned.
        if (error) failures.push(error);
      }
      if (failures.length > 0) throw failures[0];
    },
    async deleteUser(userId) {
      const { error } = await db.auth.admin.deleteUser(userId);
      if (error && error.status !== 404) throw error;
    },
  };
}
