import { REPORT } from "@repo/config";
import type { Forecast, Instant, LocalDate, WeekReport } from "@repo/core";
import { z } from "zod";
import { PlanFacts } from "../contract/feasibility";
import type { ServiceClient } from "../store";
import { Contract } from "./contract-state";
import { readRows } from "./watch-store";

/** A contract whose Sunday is settled, and what that week is told from (REP-01). */
export const WeekRow = Contract.extend({
  estimate: PlanFacts.shape.estimate,
  sunday: z.iso.date(),
  firstDay: z.iso.date(),
  worked: z.array(PlanFacts.shape.worked.element.extend({ date: z.iso.date() })),
  debts: z.number(),
  violations: z.number(),
  leisureMin: z.number(),
  timeboxes: z.object({ count: z.number(), minutes: z.number() }),
});

const Stats = z.object({
  week: z.number(),
  from: z.string(),
  to: z.string(),
  assigned: z.number(),
  passed: z.number(),
  percent: z.number().nullable(),
  debts: z.number(),
  violations: z.number(),
  leisureMin: z.number(),
  leisureTasks: z.number().nullable(),
});
/** A stored report (REP-08). */
export const Report: z.ZodType<WeekReport> = z
  .object({
    stats: Stats,
    forecast: z.object({ date: z.string().nullable(), lateDays: z.number().nullable() }).nullable(),
  })
  .transform(({ stats, forecast }) => ({ ...stats, forecast }));

export type NewReport = {
  contractId: string;
  weekStart: LocalDate;
  stats: Omit<WeekReport, "forecast">;
  forecast: Forecast | null;
};
export type ReportStore = {
  weekEnds(now: Instant): Promise<z.output<typeof WeekRow>[]>;
  /** Stores what is new and still belongs to an active contract; says how many (REP-07). */
  save(reports: NewReport[]): Promise<number>;
};

export function supabaseReportStore(
  db: ServiceClient,
  log: (message: string, info: Record<string, unknown>) => void,
): ReportStore {
  return {
    async weekEnds(now) {
      const { data, error } = await db.rpc("load_week_ends", { p_now: now, p_limit: REPORT.BATCH });
      if (error) throw error;
      return readRows(WeekRow, data, (contractId) => log("row not readable", { contractId }));
    },
    async save(reports) {
      const { data, error } = await db.rpc("save_reports", { p_rows: reports });
      if (error) throw error;
      return data;
    },
  };
}
