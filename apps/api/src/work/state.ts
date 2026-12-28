import type { Locale } from "@repo/config";
import type {
  AppealState,
  ContractSetup,
  DayPlanState,
  Instant,
  OffTaskReport,
  Session,
  Task,
} from "@repo/core";
import { VerifyMethod } from "@repo/playbooks";
import { z } from "zod";
import {
  Appeals,
  Contract,
  contractSetup,
  Day,
  instant,
  RestDays,
  Sessions,
  TaskRow,
} from "../jobs/contract-state";
import type { NewTask } from "../jobs/engine-store";

const Work = Contract.extend({
  restDays: RestDays,
  days: z.array(Day),
  tasks: z.array(
    TaskRow.extend({
      taskType: z.string(),
      candidateId: z.string().nullable(),
      title: z.string(),
      instructions: z.array(z.string()),
      acceptance: z.array(z.string()),
      verify: z.array(VerifyMethod),
      startedAt: instant.nullable(),
      sessionCode: z.string().nullable(),
    }),
  ),
  sessions: Sessions,
  appeals: Appeals,
});

/** What core does not know about a task. Core keeps unknown fields when it changes a task. */
type TaskFacts = Pick<
  z.output<typeof Work>["tasks"][number],
  | "taskType"
  | "candidateId"
  | "title"
  | "instructions"
  | "acceptance"
  | "verify"
  | "startedAt"
  | "sessionCode"
>;
export type WorkTask = Task & { id: string } & TaskFacts;

export type LoadedWork = {
  contractId: string;
  userId: string;
  revision: number;
  locale: Locale;
  setup: ContractSetup;
  days: DayPlanState[];
  /** ledger: new entries only, because core appends to what it gets. */
  state: AppealState;
};

/** jsonb of load_work. */
export function parseWork(value: unknown): LoadedWork {
  const w = Work.parse(value);
  return {
    contractId: w.contractId,
    userId: w.userId,
    revision: w.revision,
    locale: w.locale,
    setup: { ...contractSetup(w), restDays: w.restDays },
    days: w.days,
    state: { tasks: w.tasks, sessions: w.sessions, appeals: w.appeals, ledger: [] },
  };
}

export function findTask(state: Pick<AppealState, "tasks">, taskId: string): WorkTask | null {
  // Every task with an id came from parseWork.
  return (state.tasks.find((t) => t.id === taskId) as WorkTask | undefined) ?? null;
}

/** A submission as it is handed in. */
export type HandedIn = {
  kind: string;
  payload: Payload;
  storagePath: string | null;
  verify: VerifyMethod[];
  results: Results;
};
/** What the graders and the quiz writer read later. */
export type Payload = {
  text?: string;
  pastedChars?: number;
  /** Of the session in which the photo was taken; the next session has another one. */
  sessionCode?: string;
  commits?: string[];
  addedLines?: number;
  diff?: string;
};
export type StoredResult = {
  result: "pass" | "fail" | "skipped";
  score?: number;
  feedback?: string;
  model?: string;
  promptVersion?: string;
  /** Why it failed, if not for its score. */
  reason?: "SESSION_CODE" | "UNREADABLE";
};
export type Results = Partial<Record<string, StoredResult>>;
export type Grade = { score: number | null; feedback: string | null };

/** Rows core did not have: the submission itself, its grade, the text of a variant. */
export type Extras = {
  work?: HandedIn;
  grade?: Grade;
  /** By the id of the task they replace. */
  variants?: Map<string, NewTask>;
  /** Off-task visits that count (SIG-04). */
  violations?: OffTask[];
};
export type OffTask = OffTaskReport & { sessionId: string };

type NewVariant = Omit<NewTask, "windowId"> & { windowId: null } & Pick<
    Task,
    "date" | "isDebt" | "debtSince" | "originTaskId" | "createdAt"
  >;
export type WorkPatch = {
  tasks: Pick<
    WorkTask,
    | "id"
    | "status"
    | "isDebt"
    | "debtSince"
    | "cancelReason"
    | "attempts"
    | "quizVersion"
    | "passedAt"
    | "startedAt"
    | "sessionCode"
  >[];
  newTasks: NewVariant[];
  sessions: Session[];
  /** With `work` when handed in, with `grade` when decided. */
  submissions: (Task["submissions"][number] & { taskId: string; work?: HandedIn; grade?: Grade })[];
  ledger: AppealState["ledger"];
  appeals: AppealState["appeals"];
  violations: OffTask[];
};

/** Only the rows that changed (save_work). Core returns untouched rows as the same objects. */
export function workPatch(before: AppealState, after: AppealState, extras: Extras): WorkPatch {
  const old = new Set<object>([
    ...before.tasks,
    ...before.sessions,
    ...before.appeals,
    ...before.tasks.flatMap((t) => t.submissions),
  ]);
  const changed = after.tasks.filter((t) => !old.has(t));
  return {
    tasks: changed.flatMap((t) => {
      if (t.id === undefined) return [];
      const { startedAt, sessionCode } = t as WorkTask;
      const { id, status, isDebt, debtSince, cancelReason, attempts, quizVersion, passedAt } = t;
      return [
        {
          id,
          status,
          isDebt,
          debtSince,
          cancelReason,
          attempts,
          quizVersion,
          passedAt,
          startedAt,
          sessionCode,
        },
      ];
    }),
    newTasks: changed.flatMap((t) => {
      if (t.id !== undefined) return [];
      const text = extras.variants?.get(t.originTaskId ?? "");
      if (text === undefined) throw new Error("variant without a text");
      const { date, isDebt, debtSince, originTaskId, createdAt } = t;
      return [{ ...text, windowId: null, date, isDebt, debtSince, originTaskId, createdAt }];
    }),
    sessions: after.sessions.filter((s) => !old.has(s)),
    submissions: changed.flatMap((t) =>
      t.submissions
        .filter((s) => !old.has(s))
        .map((s) => ({
          taskId: t.id ?? "",
          ...s,
          ...(s.verdict === null ? { work: extras.work } : { grade: extras.grade }),
        })),
    ),
    ledger: after.ledger,
    appeals: after.appeals.filter((a) => !old.has(a)),
    violations: extras.violations ?? [],
  };
}

export type SubmissionItem = {
  id: string;
  taskId: string;
  attemptNo: number;
  submittedAt: Instant;
  verdict: "pass" | "fail" | null;
  payload: Payload;
  storagePath: string | null;
  verify: VerifyMethod[];
  results: Results;
  /** What the user reads once there is a verdict; an appeal that is won replaces it. */
  grade: Grade;
  /** Runs of the cron that called the AI for it (VER-08). */
  tries: number;
  /** The quiz of this attempt, with its answers: never send it to a client. */
  quiz: StoredQuiz | null;
};
export type StoredQuiz = {
  id: string;
  revision: number;
  items: { question: string; options: string[] }[];
  answers: number[];
  responses: (number | null)[];
  questionStartedAt: Instant | null;
  score: number | null;
  passed: boolean | null;
  createdAt: Instant;
};
