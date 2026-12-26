import { PLANNER } from "@repo/config";
import type { Instant, LocalDate } from "@repo/core";
import { z } from "zod";
import type { ServiceClient } from "../store";
import { Contract, Day, instant, Sessions, Span, TaskRow } from "./contract-state";

/** A contract with changes that took effect and are not marked yet (JOB-01). */
export const DueRow = Contract.extend({
  protectedBlocks: z.array(Span),
  estimate: z.object({ minHours: z.number(), maxHours: z.number() }).nullable(),
});
/** A contract that no browser of its user has reported for (JOB-03). */
export const SilentRow = z.object({
  contractId: z.string(),
  userId: z.string(),
  revision: z.number().int(),
  signedAt: instant,
  lastWarningSentAt: instant.nullable(),
  lastHeartbeatAt: instant.nullable(),
  days: z.array(Day),
});
/** A day with a window that is open for long, and the work that is left (JOB-05). */
export const LateRow = z.object({
  userId: z.string(),
  day: Day,
  tasks: z.array(TaskRow),
  sessions: Sessions,
});

/** One row that cannot be read must not cost the others their turn; `broken` hears of it. */
export function readRows<T extends z.ZodType>(
  row: T,
  value: unknown,
  broken: (id: string) => void,
): z.output<T>[] {
  return z
    .array(z.unknown())
    .parse(value)
    .flatMap((item) => {
      const parsed = row.safeParse(item);
      if (parsed.success) return [parsed.data];
      const named = z.looseObject({ contractId: z.string() }).safeParse(item);
      broken(named.success ? named.data.contractId : "unknown");
      return [];
    });
}

/** What the check of the plan said once a change was in force (JOB-02). */
export type StoredFeasibility = {
  verdict: "ok" | "ok_with_warning" | "reject";
  reason: string | null;
  committedHours: number;
  minHours: number;
  maxHours: number;
};

/** Data of the hourly jobs. They work across users; ids come from here, never from a client. */
export type WatchStore = {
  dueChanges(now: Instant): Promise<z.output<typeof DueRow>[]>;
  /** False if the contract changed since it was loaded. */
  saveChanges(
    contractId: string,
    revision: number,
    changeIds: string[],
    appliedAt: Instant,
    feasibility: StoredFeasibility | null,
  ): Promise<boolean>;
  silent(
    now: Instant,
    gapSince: Instant,
    abandonSince: Instant,
  ): Promise<z.output<typeof SilentRow>[]>;
  /** Gaps that are stored already stay as they are (HB-05). */
  recordGaps(gaps: { userId: string; gapStartedAt: Instant }[], now: Instant): Promise<void>;
  /** All of HB-02 or nothing: false if the contract changed or a heartbeat came (JOB-04). */
  abandon(
    contractId: string,
    revision: number,
    heartbeat: Instant | null,
    now: Instant,
  ): Promise<boolean>;
  late(now: Instant, lateSince: Instant): Promise<z.output<typeof LateRow>[]>;
  /** One per window (SESS-03). */
  recordLateStarts(
    late: { userId: string; date: LocalDate; windowId: string }[],
    now: Instant,
  ): Promise<void>;
};

export function supabaseWatchStore(
  db: ServiceClient,
  log: (message: string, info: Record<string, unknown>) => void,
): WatchStore {
  const broken = (contractId: string) => log("row not readable", { contractId });
  return {
    async dueChanges(now) {
      const { data, error } = await db.rpc("load_due_changes", {
        p_now: now,
        p_limit: PLANNER.BATCH.APPLY,
      });
      if (error) throw error;
      return readRows(DueRow, data, broken);
    },
    async saveChanges(contractId, revision, changeIds, appliedAt, feasibility) {
      const { data, error } = await db.rpc("save_changes", {
        p_contract_id: contractId,
        p_revision: revision,
        p_ids: changeIds,
        p_applied_at: appliedAt,
        p_feasibility: feasibility,
      });
      if (error) throw error;
      return data;
    },
    async silent(now, gapSince, abandonSince) {
      const { data, error } = await db.rpc("load_silent", {
        p_now: now,
        p_gap_since: gapSince,
        p_abandon_since: abandonSince,
        p_limit: PLANNER.BATCH.ROWS,
      });
      if (error) throw error;
      return readRows(SilentRow, data, broken);
    },
    async recordGaps(gaps, now) {
      const { error } = await db.from("violations").upsert(
        gaps.map((g) => ({
          user_id: g.userId,
          kind: "heartbeat_gap" as const,
          gap_started_at: g.gapStartedAt,
          at: now,
        })),
        { onConflict: "user_id,gap_started_at", ignoreDuplicates: true },
      );
      if (error) throw error;
    },
    async abandon(contractId, revision, heartbeat, now) {
      const { data, error } = await db.rpc("abandon_contract", {
        p_contract_id: contractId,
        p_revision: revision,
        // The generated type does not know that the function takes null.
        p_heartbeat: heartbeat as string,
        p_now: now,
      });
      if (error) throw error;
      return data;
    },
    async late(now, lateSince) {
      const { data, error } = await db.rpc("load_late", {
        p_now: now,
        p_late_since: lateSince,
        p_limit: PLANNER.BATCH.ROWS,
      });
      if (error) throw error;
      return readRows(LateRow, data, broken);
    },
    async recordLateStarts(late, now) {
      const { error } = await db.from("violations").upsert(
        late.map((v) => ({
          user_id: v.userId,
          kind: "late_start" as const,
          window_date: v.date,
          window_id: v.windowId,
          at: now,
        })),
        { onConflict: "user_id,window_date,window_id", ignoreDuplicates: true },
      );
      if (error) throw error;
    },
  };
}
