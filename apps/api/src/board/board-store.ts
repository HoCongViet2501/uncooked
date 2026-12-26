import { BOARD } from "@repo/config";
import type { Instant } from "@repo/core";
import { z } from "zod";
import { instant } from "../jobs/contract-state";
import type { ServiceClient } from "../store";

/** What the pages show of a task and core does not need. */
export type TaskText = { id: string; why: string | null; windowId: string | null };
export type RecordRows = {
  streak: { current: number; best: number };
  ledger: { delta: number; reason: string; at: Instant; title: string | null }[];
  discipline: { kind: string; at: Instant }[];
};

/** Reads for the pages. Every query names the user (the service role skips RLS). */
export type BoardStore = {
  taskTexts(userId: string, taskIds: string[]): Promise<TaskText[]>;
  streak(userId: string, contractId: string): Promise<RecordRows["streak"]>;
  /** Newest first, of every contract of the user (BOARD-05). */
  record(userId: string, contractId: string | null): Promise<RecordRows>;
};

const Ledger = z.array(
  z.object({
    delta: z.number(),
    reason: z.enum(["unfinished", "failed", "paid", "bankrupt", "appeal"]),
    at: instant,
    tasks: z.object({ title: z.string() }).nullable(),
  }),
);
const Discipline = z.array(
  z.object({
    kind: z.enum(["bankruptcy", "emergency_unlock", "abandoned", "sick_day"]),
    at: instant,
  }),
);

export function supabaseBoardStore(db: ServiceClient): BoardStore {
  async function streak(userId: string, contractId: string) {
    const { data, error } = await db
      .from("contracts")
      .select("current_streak, best_streak")
      .eq("user_id", userId)
      .eq("id", contractId)
      .single();
    if (error) throw error;
    return { current: data.current_streak, best: data.best_streak };
  }
  return {
    streak,
    async taskTexts(userId, taskIds) {
      if (taskIds.length === 0) return [];
      const { data, error } = await db
        .from("tasks")
        .select("id, why, window_id")
        .eq("user_id", userId)
        .in("id", taskIds);
      if (error) throw error;
      return data.map((t) => ({ id: t.id, why: t.why, windowId: t.window_id }));
    },
    async record(userId, contractId) {
      const [ledger, discipline, current] = await Promise.all([
        db
          .from("debt_ledger")
          .select("delta, reason, at, tasks(title)")
          .eq("user_id", userId)
          .order("at", { ascending: false })
          .order("id")
          .limit(BOARD.RECORD_LIMIT),
        db
          .from("discipline_records")
          .select("kind, at")
          .eq("user_id", userId)
          .order("at", { ascending: false }),
        contractId === null ? { current: 0, best: 0 } : streak(userId, contractId),
      ]);
      if (ledger.error) throw ledger.error;
      if (discipline.error) throw discipline.error;
      return {
        streak: current,
        ledger: Ledger.parse(ledger.data).map(({ tasks, ...entry }) => ({
          ...entry,
          title: tasks?.title ?? null,
        })),
        discipline: Discipline.parse(discipline.data),
      };
    },
  };
}
