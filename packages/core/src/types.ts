import type { LocalTime } from "@repo/config";

export type { LocalTime };

/** ISO-8601 instant in UTC, e.g. "2026-12-07T17:00:00.000Z". */
export type Instant = string;
/** Calendar date "YYYY-MM-DD" (a day label, no zone). */
export type LocalDate = string;
/** ISO weekday as in Luxon: 1 = Monday … 7 = Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type ScheduleWindow = { id: string; weekday: Weekday; start: LocalTime; end: LocalTime };
export type ProtectedBlock = { weekday: Weekday; start: LocalTime; end: LocalTime };

export type SnapshotWindow = {
  id: string;
  start: LocalTime;
  end: LocalTime;
  startsAt: Instant;
  endsAt: Instant;
  tasks: number;
};

export type DaySnapshot = {
  date: LocalDate;
  tz: string;
  startsAt: Instant;
  endsAt: Instant;
  windows: SnapshotWindow[];
  quota: number;
  quotaRef: number;
};

export type DayPlanState = DaySnapshot & {
  planAfter: Instant | null;
  plannedAt: Instant | null;
  settledAt: Instant | null;
  quotaMet: boolean | null;
  streakAfter: number | null;
};

export type TaskStatus = "scheduled" | "active" | "submitted" | "passed" | "failed" | "cancelled";
export type CancelReason = "sick" | "bankrupt" | "appeal";

export type Submission = {
  attemptNo: number;
  submittedAt: Instant;
  verdict: "pass" | "fail" | null;
  verdictAt: Instant | null;
  /** Verifier that decided a failing verdict (ATT-04, APL-03); null otherwise. */
  verifier: string | null;
};

/** A task. Records created by core have no `id`; the API inserts them and the DB assigns one. */
export type Task = {
  id?: string;
  date: LocalDate;
  status: TaskStatus;
  isDebt: boolean;
  debtSince: LocalDate | null;
  originTaskId: string | null;
  cancelReason: CancelReason | null;
  attempts: number;
  createdAt: Instant;
  passedAt: Instant | null;
  allowedDomains: string[];
  submissions: Submission[];
};

export type LedgerReason = "unfinished" | "failed" | "paid" | "bankrupt";
export type LedgerEntry = {
  id?: string;
  taskId: string | null;
  delta: number;
  reason: LedgerReason;
  at: Instant;
};

export type Lockdown = {
  id?: string;
  kind: "bankrupt" | "voluntary";
  startsAt: Instant;
  endsAt: Instant;
};

export type Unlock = {
  id: string;
  status: "pending" | "granted" | "expired";
  grantedAt: Instant | null;
  expiresAt: Instant | null;
};

export type StreakState = { current: number; best: number };
export type DisciplineRecord = { id?: string; kind: "bankruptcy"; at: Instant };

/** State changed by settlement (rules-spec §4–§7). */
export type SettleState = {
  day: DayPlanState;
  tasks: Task[];
  ledger: LedgerEntry[];
  streak: StreakState;
  lockdowns: Lockdown[];
  discipline: DisciplineRecord[];
};

export type BlockMode = "blacklist" | "whitelist";
export type EnforcementStatus =
  | "LOCKDOWN_WHITELIST"
  | "LOCKDOWN_BANKRUPT"
  | "EMERGENCY"
  | "DEBT_LOCK"
  | "WINDOW_LOCK"
  | "BUDGET"
  | "FREE";

export type CoreEvent =
  | { type: "DAY_SETTLED"; date: LocalDate; quotaMet: boolean; streakAfter: number }
  | { type: "DAY_PLANNED"; date: LocalDate; quota: number }
  | { type: "PLAN_MISSING"; date: LocalDate; key: string }
  | { type: "TASK_DEBTED"; taskId: string; debtSince: LocalDate }
  | { type: "DEBT_PAID"; taskId: string }
  | { type: "TASK_VARIANT_REQUESTED"; originTaskId: string; debtSince: LocalDate }
  | { type: "BANKRUPTCY"; date: LocalDate; cancelledTaskIds: string[]; lockdownEndsAt: Instant }
  | { type: "STREAK_CHANGED"; from: number; to: number }
  | { type: "EMERGENCY_EXPIRED"; unlockId: string };
