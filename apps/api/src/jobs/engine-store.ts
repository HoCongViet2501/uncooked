import { PLANNER } from "@repo/config";
import type {
  DayPlanState,
  Difficulty,
  DisciplineRecord,
  Instant,
  LedgerEntry,
  LocalDate,
  Lockdown,
  Session,
  StreakState,
  Task,
} from "@repo/core";
import type { VerifyMethod } from "@repo/playbooks";
import type { ServiceClient } from "../store";
import {
  type LoadedPlanning,
  type LoadedSettlement,
  parsePlanning,
  parseSettlement,
} from "./contract-state";

const DAY_MS = 86_400_000;
const PRIMARY_KEY = "source,id";

export type DueKind = "settle" | "guard" | "plan";
export type PoolSource = "leetcode_pool" | "hf_models" | "github_repos";
export type PoolEntry = {
  id: string;
  title: string;
  difficulty: Difficulty | null;
  tags: string[];
  detail: string;
};

/** Only the rows that change (save_settlement). */
export type SettlementPatch = {
  day: DayPlanState;
  streak: StreakState;
  tasks: Task[];
  sessions: Session[];
  ledger: LedgerEntry[];
  lockdowns: Lockdown[];
  discipline: DisciplineRecord[];
  next: DayPlanState;
};

export type NewTask = {
  windowId: string;
  taskType: string;
  candidateId: string;
  title: string;
  why: string;
  instructions: string[];
  timeboxMin: number;
  difficulty: Difficulty | null;
  acceptance: string[];
  verify: VerifyMethod[];
  allowedDomains: string[];
  /** Null for a task written without AI (architecture rule 5). */
  model: string | null;
  promptVersion: string | null;
  /** Null if the quiz is written after the work is handed in (M9). */
  quiz: { items: { question: string; options: string[] }[]; answers: number[] } | null;
};
export type NewPlan = {
  date: LocalDate;
  /** The quota that was loaded; a sick day may have changed it meanwhile (REST-05). */
  quota: number;
  /** What was planned for, smaller if the plan is late (PLAN-12). */
  day: Pick<DayPlanState, "quota" | "windows">;
  plannedAt: Instant;
  tasks: NewTask[];
};

/** Data of the cron jobs. They work across users, so ids come from dueDays, never from a client. */
export type EngineStore = {
  dueDays(
    now: Instant,
    guardUntil: Instant,
    lateSince: Instant,
  ): Promise<{ contractId: string; kind: DueKind }[]>;
  loadSettlement(contractId: string): Promise<LoadedSettlement | null>;
  /** False if the contract changed since it was loaded. */
  saveSettlement(contractId: string, revision: number, patch: SettlementPatch): Promise<boolean>;
  loadPlanning(contractId: string): Promise<LoadedPlanning | null>;
  /** False if another run is planning the day. */
  claimPlan(contractId: string, date: LocalDate, now: Instant, until: Instant): Promise<boolean>;
  /** False if the day was planned, settled or taken off meanwhile. */
  savePlan(contractId: string, plan: NewPlan): Promise<boolean>;
  readPool(source: PoolSource, now: Instant): Promise<PoolEntry[]>;
  /** Adds and updates; rows that are no longer listed simply grow old. */
  savePool(source: PoolSource, rows: PoolEntry[], now: Instant): Promise<void>;
};

export function supabaseEngineStore(db: ServiceClient): EngineStore {
  return {
    async dueDays(now, guardUntil, lateSince) {
      const { data, error } = await db.rpc("due_days", {
        p_now: now,
        p_guard_until: guardUntil,
        p_late_since: lateSince,
        p_settle: PLANNER.BATCH.SETTLE,
        p_guard: PLANNER.BATCH.GUARD,
        p_plan: PLANNER.BATCH.PLAN,
      });
      if (error) throw error;
      return data.flatMap(({ contract_id, kind }) =>
        kind === "settle" || kind === "guard" || kind === "plan"
          ? [{ contractId: contract_id, kind }]
          : [],
      );
    },
    async loadSettlement(contractId) {
      const { data, error } = await db.rpc("load_settlement", { p_contract_id: contractId });
      if (error) throw error;
      return data === null ? null : parseSettlement(data);
    },
    async saveSettlement(contractId, revision, patch) {
      const { data, error } = await db.rpc("save_settlement", {
        p_contract_id: contractId,
        p_revision: revision,
        p_patch: patch,
      });
      if (error) throw error;
      return data;
    },
    async loadPlanning(contractId) {
      const { data, error } = await db.rpc("load_planning", { p_contract_id: contractId });
      if (error) throw error;
      return data === null ? null : parsePlanning(data);
    },
    async claimPlan(contractId, date, now, until) {
      const { data, error } = await db.rpc("claim_plan", {
        p_contract_id: contractId,
        p_date: date,
        p_now: now,
        p_until: until,
      });
      if (error) throw error;
      return data;
    },
    async savePlan(contractId, plan) {
      const { data, error } = await db.rpc("save_plan", {
        p_contract_id: contractId,
        p_date: plan.date,
        p_quota: plan.quota,
        p_planned_at: plan.plannedAt,
        p_day: plan.day,
        p_tasks: plan.tasks,
      });
      if (error) throw error;
      return data;
    },
    async readPool(source, now) {
      const oldest = new Date(Date.parse(now) - PLANNER.POOL_MAX_AGE_DAYS * DAY_MS).toISOString();
      const { data, error } = await db
        .from("pool_candidates")
        .select("id, title, difficulty, tags, detail")
        .eq("source", source)
        .gte("refreshed_at", oldest)
        .order("refreshed_at", { ascending: false })
        .limit(PLANNER.POOL_ROWS);
      if (error) throw error;
      return data;
    },
    async savePool(source, rows, now) {
      const { error } = await db.from("pool_candidates").upsert(
        rows.map((r) => ({ ...r, source, refreshed_at: now })),
        { onConflict: PRIMARY_KEY },
      );
      if (error) throw error;
    },
  };
}
