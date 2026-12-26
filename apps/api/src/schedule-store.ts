import type { LocalDate, ProtectedBlock, ScheduleWindow, Weekday } from "@repo/core";
import { z } from "zod";
import type { RoadmapWeek } from "./sources-store";
import type { ServiceClient } from "./store";

export type LabeledBlock = ProtectedBlock & { label: string | null };

/** assessments.estimate: the AI's hours for this goal and level (ONB-12), with its source (rule 5). */
const StoredEstimate = z.object({
  minHours: z.number(),
  maxHours: z.number(),
  why: z.string(),
  model: z.string(),
  promptVersion: z.string(),
});
export type StoredEstimate = z.output<typeof StoredEstimate>;

export type DraftSchedule = {
  windows: ScheduleWindow[];
  protectedBlocks: LabeledBlock[];
  estimate: StoredEstimate | null;
};

/** Onboarding steps 5 and 6. Every query is scoped to the user (service role skips RLS). */
export type ScheduleStore = {
  getSchedule(userId: string, draftId: string): Promise<DraftSchedule>;
  /** Replaces the whole schedule; false if the draft is gone or signed. */
  saveSchedule(
    userId: string,
    draftId: string,
    input: { windows: Omit<ScheduleWindow, "id">[]; protectedBlocks: LabeledBlock[] },
  ): Promise<boolean>;
  /** The first estimate of a placement stays; false if there is one or the placement is gone. */
  saveEstimate(userId: string, placementId: string, estimate: StoredEstimate): Promise<boolean>;
  /** Moves the deadline with its roadmap; false if `from` is no longer the draft's deadline. */
  extendDeadline(
    userId: string,
    draftId: string,
    from: LocalDate,
    to: LocalDate,
    weeks: RoadmapWeek[],
  ): Promise<boolean>;
};

/** The columns have the same checks (local_time domains, weekday 1–7). */
const range = (row: { weekday: number; start_time: string; end_time: string }) => ({
  weekday: row.weekday as Weekday,
  start: row.start_time as ScheduleWindow["start"],
  end: row.end_time as ScheduleWindow["end"],
});

export function supabaseScheduleStore(db: ServiceClient): ScheduleStore {
  return {
    async getSchedule(userId, draftId) {
      const [windows, blocks, placement] = await Promise.all([
        db
          .from("schedule_windows")
          .select("id, weekday, start_time, end_time")
          .eq("contract_id", draftId)
          .eq("user_id", userId)
          .order("weekday")
          .order("start_time"),
        db
          .from("protected_blocks")
          .select("weekday, start_time, end_time, label")
          .eq("contract_id", draftId)
          .eq("user_id", userId)
          .order("weekday")
          .order("start_time"),
        db
          .from("assessments")
          .select("estimate")
          .eq("contract_id", draftId)
          .eq("user_id", userId)
          .eq("kind", "placement")
          .maybeSingle(),
      ]);
      for (const { error } of [windows, blocks, placement]) if (error) throw error;
      const estimate = placement.data?.estimate ?? null;
      return {
        windows: (windows.data ?? []).map((w) => ({ id: w.id, ...range(w) })),
        protectedBlocks: (blocks.data ?? []).map((b) => ({ ...range(b), label: b.label })),
        estimate: estimate === null ? null : StoredEstimate.parse(estimate),
      };
    },
    async saveSchedule(userId, draftId, input) {
      const { data, error } = await db.rpc("save_schedule", {
        p_user_id: userId,
        p_contract_id: draftId,
        p_windows: input.windows,
        p_blocks: input.protectedBlocks,
      });
      if (error) throw error;
      return data;
    },
    async saveEstimate(userId, placementId, estimate) {
      const { data, error } = await db
        .from("assessments")
        .update({ estimate })
        .eq("id", placementId)
        .eq("user_id", userId)
        .is("estimate", null)
        .select("id");
      if (error) throw error;
      return data.length > 0;
    },
    async extendDeadline(userId, draftId, from, to, weeks) {
      const { data, error } = await db.rpc("extend_deadline", {
        p_user_id: userId,
        p_contract_id: draftId,
        p_old_deadline: from,
        p_deadline: to,
        p_weeks: weeks.map(({ weekIndex: _weekIndex, ...objectives }) => objectives),
      });
      if (error) throw error;
      return data;
    },
  };
}
