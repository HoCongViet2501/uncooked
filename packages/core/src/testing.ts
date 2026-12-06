// Test builders shared by core tests. Not exported from the package.
import { buildDaySnapshot, newDayPlan } from "./plan";
import { addDays } from "./time";
import type {
  ContractTerms,
  DayPlanState,
  DaySnapshot,
  ScheduleWindow,
  SettleState,
  Submission,
  Task,
} from "./types";

let seq = 0;

export function makeTask(overrides: Partial<Task> = {}): Task {
  seq += 1;
  return {
    id: `t${seq}`,
    date: "2026-12-07",
    status: "scheduled",
    isDebt: false,
    debtSince: null,
    originTaskId: null,
    cancelReason: null,
    attempts: 0,
    createdAt: "2026-12-06T17:30:00.000Z",
    passedAt: null,
    allowedDomains: [],
    submissions: [],
    timeboxMin: 35,
    quizVersion: 0,
    ...overrides,
  };
}

export function passed(
  submittedAt: string,
  verdictAt: string,
  overrides: Partial<Task> = {},
): Task {
  const submission: Submission = {
    attemptNo: 1,
    submittedAt,
    verdict: "pass",
    verdictAt,
    verifier: null,
  };
  return makeTask({
    status: "passed",
    attempts: 1,
    passedAt: verdictAt,
    submissions: [submission],
    ...overrides,
  });
}

export function submitted(submittedAt: string, overrides: Partial<Task> = {}): Task {
  const submission: Submission = {
    attemptNo: 1,
    submittedAt,
    verdict: null,
    verdictAt: null,
    verifier: null,
  };
  return makeTask({ status: "submitted", attempts: 1, submissions: [submission], ...overrides });
}

/** Weekly schedule: every day 20:00–21:00 at 2 tasks/hour → quota 2, quotaRef 2. */
export const DAILY_SCHEDULE: ScheduleWindow[] = ([1, 2, 3, 4, 5, 6, 7] as const).map((weekday) => ({
  id: `d${weekday}`,
  weekday,
  start: "20:00",
  end: "21:00",
}));

export function makeDay(
  date: string,
  tz: string,
  overrides: Partial<DayPlanState> = {},
): DayPlanState {
  const snapshot = buildDaySnapshot({
    date,
    tz,
    schedule: DAILY_SCHEDULE,
    tasksPerHour: 2,
    restDay: false,
  });
  return { ...newDayPlan(snapshot, null), plannedAt: snapshot.startsAt, ...overrides };
}

export function makeSettleState(
  day: DayPlanState,
  tasks: Task[],
  overrides: Partial<SettleState> = {},
): SettleState {
  return {
    day,
    tasks,
    ledger: tasks
      .filter((t) => t.isDebt && !["passed", "failed", "cancelled"].includes(t.status))
      .map((t) => ({
        taskId: t.id ?? null,
        delta: 1,
        reason: "unfinished" as const,
        at: "2026-12-01T00:00:00.000Z",
      })),
    streak: { current: 3, best: 5 },
    lockdowns: [],
    discipline: [],
    sessions: [],
    ...overrides,
  };
}

/** Day snapshots for every date in [from, to] in one zone (DAILY_SCHEDULE), for verdict contexts. */
export function daysIn(tz: string, from = "2026-10-20", to = "2026-12-31"): DaySnapshot[] {
  const days: DaySnapshot[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(makeDay(d, tz));
  return days;
}

/** Contract terms matching DAILY_SCHEDULE at 2 tasks/hour. */
export const BASE_TERMS: ContractTerms = {
  schedule: DAILY_SCHEDULE,
  tasksPerHour: 2,
  deadline: "2027-03-31",
  goal: { text: "Solve 300 problems" },
  playbook: { slug: "dev-leetcode", version: 1 },
  blockMode: "blacklist",
  blacklist: ["youtube.com", "facebook.com"],
  whitelist: [],
  budgetMin: 60,
  extra: { level: "beginner" },
};
