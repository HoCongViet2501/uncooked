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
  timeboxMin: number;
  /** Quiz set of the current attempt; a retry starts with attempts + 1 (ATT-03). */
  quizVersion: number;
};

/** A work session; open while endedAt is null and its task is active (rules-spec §0). */
export type Session = {
  id?: string;
  taskId: string;
  startedAt: Instant;
  endedAt: Instant | null;
  violationCount: number;
  overtimeAt: Instant | null;
};

export type LedgerReason = "unfinished" | "failed" | "paid" | "bankrupt" | "appeal";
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

/** An emergency unlock request. Limits count `grantedAt`, since `expired` covers both outcomes. */
export type Unlock = {
  id?: string;
  status: "pending" | "granted" | "expired";
  requestedAt: Instant;
  eligibleAt: Instant;
  grantedAt: Instant | null;
  expiresAt: Instant | null;
};

/** An appeal of a failing AI verdict, identified by (taskId, attemptNo). */
export type Appeal = {
  id?: string;
  taskId: string;
  attemptNo: number;
  requestedAt: Instant;
  result: "won" | "lost" | null;
  resolvedAt: Instant | null;
};

export type StreakState = { current: number; best: number };
export type DisciplineRecord = {
  id?: string;
  kind: "bankruptcy" | "emergency_unlock" | "abandoned" | "sick_day";
  at: Instant;
};

export type RestDay = {
  id?: string;
  date: LocalDate;
  kind: "planned" | "sick";
  status: "approved" | "cancelled";
  requestedAt: Instant;
};

/** State changed by settlement (rules-spec §4–§7). */
export type SettleState = {
  day: DayPlanState;
  tasks: Task[];
  ledger: LedgerEntry[];
  streak: StreakState;
  lockdowns: Lockdown[];
  discipline: DisciplineRecord[];
  /** Work sessions; bankruptcy closes the sessions of the tasks it cancels. */
  sessions: Session[];
};

export type BlockMode = "blacklist" | "whitelist";

export type ContractStatus = "draft" | "active" | "terminated" | "abandoned";
/** Lifecycle fields of a contract (rules-spec §17). */
export type ContractLife = {
  status: ContractStatus;
  signedAt: Instant;
  lastWarningSentAt: Instant | null;
};

/** An outbox row; `key` dedupes due signals (rules-spec §0). */
export type Notification = { id?: string; kind: string; key: string | null; createdAt: Instant };

export type ContractTerms = {
  schedule: ScheduleWindow[];
  tasksPerHour: number;
  deadline: LocalDate;
  goal: unknown;
  playbook: { slug: string; version: number };
  blockMode: BlockMode;
  blacklist: string[];
  whitelist: string[];
  budgetMin: number;
  /** Fields outside the CHG classification table (CHG-10), e.g. level. */
  extra: Record<string, unknown>;
};

export type TimezoneChange = {
  id?: string;
  fromTz: string;
  toTz: string;
  requestedAt: Instant;
  /** T(D) of the day the request was made, in the old zone (TZ-01). */
  effectiveAt: Instant;
};

export type ChangeGroup = "schedule" | "blocking";
export type ChangeKind = "tighten" | "relax";

export type ChangeOp =
  | { op: "setWindow"; window: ScheduleWindow }
  | { op: "removeWindow"; windowId: string }
  | { op: "set"; field: "tasksPerHour"; value: number }
  | { op: "set"; field: "deadline"; value: LocalDate }
  | { op: "set"; field: "goal"; value: unknown }
  | { op: "set"; field: "playbook"; value: { slug: string; version: number } }
  | { op: "set"; field: "blockMode"; value: BlockMode }
  | { op: "set"; field: "budgetMin"; value: number }
  | { op: "setExtra"; key: string; value: unknown }
  | { op: "addDomain" | "removeDomain"; list: "blacklist" | "whitelist"; domain: string };

export type ContractChange = {
  id?: string;
  group: ChangeGroup;
  kind: ChangeKind;
  ops: ChangeOp[];
  requestedAt: Instant;
  effectiveAt: Instant;
  appliedAt: Instant | null;
  cancelledAt: Instant | null;
};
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
  | { type: "EMERGENCY_REQUESTED"; eligibleAt: Instant }
  | { type: "EMERGENCY_GRANTED"; unlockId: string; expiresAt: Instant }
  | { type: "EMERGENCY_EXPIRED"; unlockId: string }
  | { type: "LOCKDOWN_STARTED"; endsAt: Instant }
  | { type: "APPEAL_RESOLVED"; taskId: string; won: boolean }
  | { type: "CONTRACT_ABANDONED" }
  | { type: "CONTRACT_TERMINATED" }
  | { type: "LAST_WARNING"; channel: "email" | "page" }
  | { type: "CHANGE_APPLIED"; group: ChangeGroup | "protected"; kind: ChangeKind | null }
  | { type: "CHANGE_SCHEDULED"; group: ChangeGroup; kind: ChangeKind; effectiveAt: Instant }
  | { type: "REST_DAY_APPROVED"; date: LocalDate; kind: RestDay["kind"] }
  | { type: "TZ_CHANGE_SCHEDULED"; toTz: string; effectiveAt: Instant }
  | { type: "TZ_MISMATCH"; profileTz: string; deviceTz: string }
  | {
      type: "VIOLATION";
      kind: "off_task";
      key: string;
      taskId: string;
      domain: string;
      count: number;
    }
  | { type: "VIOLATION"; kind: "late_start"; key: string; date: LocalDate; windowId: string }
  | { type: "VIOLATION"; kind: "heartbeat_gap"; key: string; gapStartedAt: Instant }
  | { type: "REMIND_START"; date: LocalDate; windowId: string; key: string }
  | { type: "IDLE_REMIND"; date: LocalDate; windowId: string; key: string; since: Instant }
  | { type: "SESSION_VOIDED"; taskId: string }
  | { type: "OVERTIME_FLAGGED"; taskId: string };
