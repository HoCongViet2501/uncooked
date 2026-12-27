import { LOCALES } from "@repo/config";
import { VerifyMethod } from "@repo/playbooks";
import { z } from "zod";

const Profile = z.object({
  displayName: z.string().nullable(),
  timezone: z.string(),
  ageConfirmed: z.boolean(),
  locale: z.enum(LOCALES),
});
export const ReviewedGoal = z.object({
  statement: z.string(),
  metric: z.string(),
  target: z.string(),
  deadline: z.string(),
  assumptions: z.array(z.string()),
});
export type ReviewedGoal = z.output<typeof ReviewedGoal>;
const Onboarding = z.object({
  contractId: z.string(),
  playbookSlug: z.string(),
  step: z.string(),
  goal: ReviewedGoal.nullable(),
  goalConfirmed: z.boolean(),
});
const MeResponse = z.object({
  profile: Profile,
  ready: z.boolean(),
  hasActiveContract: z.boolean().optional(),
  onboarding: Onboarding.nullable().optional(),
});
const ProfileResponse = z.object({ profile: Profile, ready: z.boolean() });
const StartResponse = z.object({ onboarding: Onboarding });
const GoalResponse = z.discriminatedUnion("status", [
  z.object({ status: z.literal("questions"), questions: z.array(z.string()) }),
  z.object({ status: z.literal("review"), goal: ReviewedGoal }),
]);
const Provider = z.enum(["leetcode", "github", "codeforces"]);
const Sources = z.object({
  step: z.string(),
  missing: z.array(z.enum([...Provider.options, "repo", "materials"])),
  needs: z.object({
    connections: z.array(Provider),
    repo: z.boolean(),
    materials: z.boolean(),
  }),
  connections: z.array(
    z.object({
      provider: Provider,
      username: z.string(),
      verified: z.boolean(),
      code: z.string().nullable(),
      repo: z.string().nullable(),
    }),
  ),
  materials: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      domains: z.array(z.string()),
      pageCount: z.number().nullable(),
      outline: z
        .object({
          chapters: z.array(
            z.object({
              id: z.string(),
              title: z.string(),
              topics: z.array(z.string()),
              pages: z.tuple([z.number(), z.number()]).nullable(),
            }),
          ),
        })
        .nullable(),
    }),
  ),
  roadmap: z.array(
    z.object({
      weekIndex: z.number(),
      title: z.string(),
      items: z.array(z.string()),
      chapterIds: z.array(z.string()),
    }),
  ),
});
/** State of onboarding step 3 (ONB-04). */
export type SourcesView = z.output<typeof Sources>;
const Outcome = z.object({
  level: z.enum(["beginner", "intermediate", "advanced"]),
  weakAreas: z.array(z.string()),
});
const Placement = z.object({
  step: z.string(),
  kind: z.enum(["quiz", "leetcode"]),
  minutes: z.number(),
  questions: z.number(),
  /** The running test; the server never sends answers (CLAUDE.md rule 6). */
  test: z
    .union([
      z.object({
        id: z.string(),
        secondsLeft: z.number(),
        questions: z.array(z.object({ question: z.string(), options: z.array(z.string()) })),
      }),
      z.object({
        id: z.string(),
        secondsLeft: z.number(),
        problem: z.object({ slug: z.string(), title: z.string() }),
      }),
    ])
    .nullable(),
  /** The last test ran out without being handed in. */
  expired: z.boolean(),
  result: z
    .union([
      Outcome.extend({ correct: z.number(), total: z.number() }),
      Outcome.extend({
        solvedInTime: z.boolean(),
        solved: z.object({ easy: z.number(), medium: z.number(), hard: z.number() }),
      }),
    ])
    .nullable(),
});
/** State of onboarding step 4 (ONB-07 to ONB-10). */
export type PlacementView = z.output<typeof Placement>;
export type PlacementSubmit =
  | { placementId: string; answers: (number | null)[] }
  | { placementId: string; giveUp: boolean };
const Range = z.object({ weekday: z.number(), start: z.string(), end: z.string() });
const LabeledRange = Range.extend({ label: z.string().nullable() });
export type ScheduleRange = z.output<typeof LabeledRange>;
export type ScheduleInput = {
  windows: z.output<typeof Range>[];
  protectedBlocks: ScheduleRange[];
};
const Schedule = z.object({
  step: z.string(),
  timezone: z.string(),
  tasksPerHour: z.number(),
  deadline: z.string(),
  windows: z.array(Range),
  protectedBlocks: z.array(LabeledRange),
  estimate: z.object({ minHours: z.number(), maxHours: z.number(), why: z.string() }).nullable(),
  /** Null until there are a schedule and an estimate. */
  assessment: z
    .object({
      verdict: z.enum(["ok", "ok_with_warning", "reject"]),
      reason: z.string().nullable(),
      committedHours: z.number(),
      shortHours: z.number(),
      feasibleDeadline: z.string().nullable(),
    })
    .nullable(),
});
/** State of onboarding steps 5 and 6 (ONB-11 to ONB-13). */
export type ScheduleView = z.output<typeof Schedule>;
const BlocklistFields = z.object({
  blockMode: z.enum(["blacklist", "whitelist"]),
  presets: z.array(z.string()),
  custom: z.array(z.string()),
  whitelist: z.array(z.string()),
});
export type BlockingInput = z.output<typeof BlocklistFields>;
const Blocking = BlocklistFields.extend({
  step: z.string(),
  saved: z.boolean(),
  blockedStudyDomains: z.array(z.string()),
  extension: z.enum(["ready", "EXTENSION_REQUIRED", "INCOGNITO_REQUIRED"]),
});
/** State of onboarding step 7 (ONB-14 to ONB-16). */
export type BlockingView = z.output<typeof Blocking>;
const Summary = z.object({
  goal: ReviewedGoal,
  level: z.string(),
  phases: z.array(z.string()),
  timezone: z.string(),
  firstDay: z.string(),
  windows: z.array(Range),
  protectedBlocks: z.array(LabeledRange),
  tasksPerWeek: z.number(),
  verdict: z.enum(["ok", "ok_with_warning", "reject"]),
  budgetMin: z.number(),
  blocklist: BlocklistFields,
  blockedStudyDomains: z.array(z.string()),
  sentence: z.string(),
  /** Sent back when signing, so changed terms are never signed unread. */
  version: z.string(),
});
/** Contract summary of onboarding step 8 (ONB-17). */
export type SignView = z.output<typeof Summary>;
const UploadResponse = z.object({
  materialId: z.string(),
  upload: z.object({ path: z.string(), token: z.string() }),
});
const TaskStatus = z.enum(["scheduled", "active", "submitted", "passed", "failed", "cancelled"]);
export type TaskStatus = z.output<typeof TaskStatus>;
const Streak = z.object({ current: z.number(), best: z.number() });
const Board = z.object({
  date: z.string(),
  tz: z.string(),
  /** What stands before the first task (BOARD-06). */
  phase: z.enum(["not_started", "planning", "unplanned", "open", "ended"]),
  windows: z.array(z.object({ start: z.string(), end: z.string() })),
  quota: z.number(),
  done: z.number(),
  debts: z.number(),
  threshold: z.number(),
  streak: Streak,
  /** The task to work on. */
  next: z.string().nullable(),
  inSession: z.string().nullable(),
  tasks: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      why: z.string().nullable(),
      timeboxMin: z.number(),
      status: TaskStatus,
      isDebt: z.boolean(),
      debtSince: z.string().nullable(),
      attempts: z.number(),
      /** Why it cannot start now; null if it can (BOARD-03). */
      blocked: z.string().nullable(),
      closed: z.boolean(),
    }),
  ),
});
/** The open day of the active contract (BOARD-01 to BOARD-03, BOARD-06). */
export type BoardView = z.output<typeof Board>;
const DebtRecord = z.object({
  tz: z.string(),
  streak: Streak,
  threshold: z.number().nullable(),
  debts: z.array(z.object({ id: z.string(), title: z.string(), debtSince: z.string().nullable() })),
  ledger: z.array(
    z.object({
      delta: z.number(),
      reason: z.enum(["unfinished", "failed", "paid", "bankrupt", "appeal"]),
      at: z.string(),
      title: z.string().nullable(),
    }),
  ),
  discipline: z.array(
    z.object({
      kind: z.enum(["bankruptcy", "emergency_unlock", "abandoned", "sick_day"]),
      at: z.string(),
    }),
  ),
});
/** Debts and the record of the user (BOARD-05). */
export type RecordView = z.output<typeof DebtRecord>;
const WeeklyReport = z.object({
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
  forecast: z.object({ date: z.string().nullable(), lateDays: z.number().nullable() }).nullable(),
});
/** The numbers of one week (REP-08). */
export type ReportView = z.output<typeof WeeklyReport>;
const ExitFacts = z.object({
  days: z.number(),
  minutes: z.number(),
  passed: z.number(),
  debts: z.number(),
  streak: z.number(),
});
/** The numbers of the last warning (OUT-01). */
export type ExitFactsView = z.output<typeof ExitFacts>;
const Leave = z.discriminatedUnion("result", [
  z.object({ result: z.literal("ended"), facts: ExitFacts }),
  /** Another browser still works under the contract. */
  z.object({ result: z.literal("kept"), otherSeenAt: z.string() }),
  z.object({ result: z.literal("none") }),
]);
/** What removing the extension did (EXIT-02, EXIT-05). */
export type LeaveView = z.output<typeof Leave>;
const Submission = z.object({
  attemptNo: z.number(),
  verdict: z.enum(["pass", "fail"]).nullable(),
  /** The verifier that failed it. */
  verifier: z.string().nullable(),
  score: z.number().nullable(),
  feedback: z.string().nullable(),
  reason: z.enum(["SESSION_CODE", "UNREADABLE"]).nullable(),
  /** Verifiers without a result yet. */
  grading: z.array(z.string()),
  quiz: z.enum(["none", "preparing", "open", "running", "done"]),
  quizScore: z.object({ correct: z.number(), total: z.number() }).nullable(),
  appeal: z.enum(["pending", "won", "lost"]).nullable(),
});
export type SubmissionView = z.output<typeof Submission>;
const Task = z.object({
  now: z.string(),
  id: z.string(),
  title: z.string(),
  why: z.string().nullable(),
  link: z.url({ protocol: /^https$/ }).nullable(),
  status: TaskStatus,
  attempts: z.number(),
  isDebt: z.boolean(),
  instructions: z.array(z.string()),
  acceptance: z.array(z.string()),
  verify: z.array(VerifyMethod),
  timeboxMin: z.number(),
  /** The session closes after this many minutes (SESS-12). */
  limitMin: z.number(),
  /** The last session closed with nothing handed in (BOARD-07). */
  lapsed: z.boolean(),
  /** Off-task visits ended the last session (BOARD-08). */
  voided: z.boolean(),
  blocked: z.string().nullable(),
  canAppeal: z.boolean(),
  replacedBy: z.string().nullable(),
  session: z
    .object({
      startedAt: z.string(),
      endsAt: z.string(),
      code: z.string().nullable(),
      /** Off-task visits that count (SIG-05). */
      violations: z.number(),
    })
    .nullable(),
  /** The latest one. */
  submission: Submission.nullable(),
});
export type TaskView = z.output<typeof Task>;
const Quiz = z.discriminatedUnion("finished", [
  z.object({ finished: z.literal(true), correct: z.number(), total: z.number() }),
  z.object({
    finished: z.literal(false),
    index: z.number(),
    total: z.number(),
    question: z.string(),
    options: z.array(z.string()),
    secondsLeft: z.number(),
  }),
]);
/** The open question of a quiz; the server never sends answers (CLAUDE.md rule 6). */
export type QuizView = z.output<typeof Quiz>;
export type QuizAnswer = { question: number; option: number };
export type SubmitBody = { text?: string; pastedChars?: number; imagePath?: string };
const Device = z.object({
  deviceId: z.string(),
  token: z.string(),
  uninstallToken: z.string(),
});
const Unlock = z.object({
  now: z.string(),
  /** Of the open day (EMG-11). */
  tz: z.string(),
  sentence: z.string(),
  /** Why a new request would be refused; null if it would not. */
  blocked: z.string().nullable(),
  left: z.number(),
  pending: z.object({ id: z.string(), eligibleAt: z.string(), confirmBy: z.string() }).nullable(),
  openUntil: z.string().nullable(),
});
/** The emergency unlock of the active contract (EMG-11). */
export type UnlockView = z.output<typeof Unlock>;
const Window = Range.extend({ id: z.string() });
const Terms = z.object({
  schedule: z.array(Window),
  tasksPerHour: z.number(),
  deadline: z.string(),
  budgetMin: z.number(),
  blockMode: z.enum(["blacklist", "whitelist"]),
  blacklist: z.array(z.string()),
  whitelist: z.array(z.string()),
});
export type TermsView = z.output<typeof Terms>;
/** The ops that the page can cause (TERM-05). */
const Op = z.union([
  z.object({ op: z.literal("setWindow"), window: Window }),
  z.object({ op: z.literal("removeWindow"), windowId: z.string() }),
  z.object({
    op: z.literal("set"),
    field: z.enum(["tasksPerHour", "budgetMin"]),
    value: z.number(),
  }),
  z.object({ op: z.literal("set"), field: z.literal("deadline"), value: z.string() }),
  z.object({
    op: z.literal("set"),
    field: z.literal("blockMode"),
    value: z.enum(["blacklist", "whitelist"]),
  }),
  z.object({
    op: z.enum(["addDomain", "removeDomain"]),
    list: z.enum(["blacklist", "whitelist"]),
    domain: z.string(),
  }),
]);
export type OpView = z.output<typeof Op>;
const Change = z.object({
  group: z.enum(["schedule", "blocking"]),
  kind: z.enum(["tighten", "relax"]),
  ops: z.array(Op),
  effectiveAt: z.string(),
});
export type ChangeView = z.output<typeof Change>;
const Consequences = z.object({
  /** Null without an estimate of the goal. */
  check: z
    .object({
      verdict: z.enum(["ok", "ok_with_warning", "reject"]),
      committedHours: z.number(),
      minHours: z.number(),
      maxHours: z.number(),
    })
    .nullable(),
  blockedStudyDomains: z.array(z.string()),
});
const Contract = Consequences.extend({
  now: z.string(),
  /** The zone in force; the profile may already carry the next one (TERM-10). */
  tz: z.string(),
  /** Sent back with an edit, so that no other change is undone unread (TERM-02). */
  version: z.string(),
  goal: z.object({ statement: z.string(), metric: z.string(), target: z.string() }).nullable(),
  inForce: Terms,
  /** With every pending change in force; an edit starts from here. */
  edited: Terms,
  pending: z.array(Change.extend({ id: z.string(), cancellable: z.boolean() })),
  protectedBlocks: z.array(LabeledRange),
  restDays: z.array(
    z.object({
      id: z.string(),
      date: z.string(),
      kind: z.enum(["planned", "sick"]),
      cancellable: z.boolean(),
    }),
  ),
  /** Why no sick day can be taken now; null if one can. */
  sickDay: z.string().nullable(),
  lockdown: z.object({ kind: z.enum(["bankrupt", "voluntary"]), endsAt: z.string() }).nullable(),
  nextZone: z.object({ tz: z.string(), effectiveAt: z.string() }).nullable(),
});
/** The signed contract and what is pending (TERM-01). */
export type ContractView = z.output<typeof Contract>;
const Preview = Consequences.extend({
  now: z.string(),
  /** Sent back with the edit: nothing else than this may be stored. */
  preview: z.string(),
  changes: z.array(Change),
});
/** What an edit would store (TERM-03). */
export type PreviewView = z.output<typeof Preview>;
export type EditInput = {
  version: string;
  terms: Omit<TermsView, "schedule"> & {
    /** Without an id: a new window. */
    schedule: (z.output<typeof Range> & { id: string | null })[];
  };
};
export type GoalResponse = z.output<typeof GoalResponse>;
export type MeResponse = z.output<typeof MeResponse>;
export type ProfileBody = Partial<z.output<typeof Profile>>;

/** A quiz answer that hangs must fail in time to be sent again (VER-06). */
const QUIZ_TIMEOUT_MS = 8000;
const ErrorBody = z.object({ error: z.string() });

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
  }
}

/**
 * The server decided, so asking again at once changes nothing. A 500 is no decision: it failed on the
 * way, and may even have done what it was asked.
 */
export const isDecision = (error: unknown): boolean =>
  error instanceof ApiError && error.status !== 500;

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** Client for apps/api; every response is parsed with Zod (CLAUDE.md: Zod at every boundary). */
export function createApiClient(
  origin: string,
  getToken: () => Promise<string | null>,
  fetchFn: Fetch = (input, init) => fetch(input, init),
) {
  async function call<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
    const token = await getToken();
    if (token === null) throw new ApiError(401, "UNAUTHORIZED");
    return ask(path, schema, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
    });
  }
  async function ask<T>(path: string, schema: z.ZodType<T>, init: RequestInit): Promise<T> {
    const res = await fetchFn(`${origin}${path}`, {
      ...init,
      headers: { ...init.headers, "Content-Type": "application/json" },
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const parsed = ErrorBody.safeParse(json);
      throw new ApiError(res.status, parsed.success ? parsed.data.error : "UNKNOWN");
    }
    return schema.parse(json);
  }
  const send = <T>(method: string, path: string, schema: z.ZodType<T>, body?: unknown) =>
    call(path, schema, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const TaskAnswer = z.object({ task: Task });
  const taskCall = async (method: string, id: string, action = "", body?: unknown) =>
    (await send(method, `/tasks/${encodeURIComponent(id)}${action}`, TaskAnswer, body)).task;
  const unlockCall = async (method: string, action = "", body?: unknown) =>
    (
      await send(
        method,
        `/unlock/emergency${action}`,
        z.object({ unlock: Unlock.nullable() }),
        body,
      )
    ).unlock;
  const contractCall = async (method: string, path = "", body?: unknown) =>
    (await send(method, `/contract${path}`, z.object({ contract: Contract.nullable() }), body))
      .contract;
  return {
    getContract: () => contractCall("GET"),
    previewEdit: (body: EditInput) => send("POST", "/contract/changes/preview", Preview, body),
    sendEdit: (body: EditInput & { preview: string }) => contractCall("POST", "/changes", body),
    cancelChange: (id: string) => contractCall("DELETE", `/changes/${encodeURIComponent(id)}`),
    saveProtected: (version: string, protectedBlocks: ScheduleRange[]) =>
      contractCall("PUT", "/protected", { version, protectedBlocks }),
    requestRestDay: (date: string) => contractCall("POST", "/rest-days", { date }),
    cancelRestDay: (id: string) => contractCall("DELETE", `/rest-days/${encodeURIComponent(id)}`),
    takeSickDay: () => contractCall("POST", "/sick-day"),
    startLockdown: (hours: number) => contractCall("POST", "/lockdowns", { hours }),
    changeTimezone: (timezone: string) => contractCall("POST", "/timezone", { timezone }),
    /** Null without an active contract. */
    getExitFacts: async () =>
      (await call("/contract/exit", z.object({ facts: ExitFacts.nullable() }))).facts,
    endContract: (phrase: string) =>
      send("POST", "/contract/terminate", z.object({ facts: ExitFacts }), { phrase }),
    /** Deletes the user and everything about them (ACC-01, ACC-02). */
    deleteAccount: (phrase: string) =>
      send("POST", "/account/delete", z.object({ deleted: z.literal(true) }), { phrase }),
    /** With the token of a browser that lost the extension; nobody has to be signed in. */
    leave: (token: string) =>
      ask("/exit", Leave, { method: "POST", body: JSON.stringify({ token }) }),
    /** Tokens for the extension of this browser, shown once (EXT-01). */
    connectDevice: (deviceId: string | null) => send("POST", "/me/devices", Device, { deviceId }),
    getUnlock: () => unlockCall("GET"),
    requestUnlock: () => unlockCall("POST"),
    confirmUnlock: (id: string, sentence: string) =>
      unlockCall("POST", "/confirm", { id, sentence }),
    getBoard: async () => (await call("/me/state", z.object({ board: Board.nullable() }))).board,
    getRecord: async () => (await call("/me/record", z.object({ record: DebtRecord }))).record,
    getReports: async () =>
      (await call("/me/reports", z.object({ reports: z.array(WeeklyReport) }))).reports,
    getTask: (id: string) => taskCall("GET", id),
    startTask: (id: string) => taskCall("POST", id, "/start"),
    submitTask: (id: string, body: SubmitBody) => taskCall("POST", id, "/submit", body),
    gradeTask: (id: string) => taskCall("POST", id, "/grade"),
    appealTask: (id: string) => taskCall("POST", id, "/appeal"),
    /** An address for one photo of the running session. */
    preparePhoto: (id: string, type: string) =>
      send(
        "POST",
        `/tasks/${encodeURIComponent(id)}/upload`,
        z.object({ path: z.string(), token: z.string() }),
        { type },
      ),
    /** Answers the open question, if there is an answer, and returns the next one. */
    takeQuiz: (id: string, answer: QuizAnswer | null) =>
      call(`/tasks/${encodeURIComponent(id)}/quiz`, Quiz, {
        method: "POST",
        body: JSON.stringify({ answer }),
        signal: AbortSignal.timeout(QUIZ_TIMEOUT_MS),
      }),
    getMe: () => call("/me", MeResponse),
    saveProfile: (body: ProfileBody) =>
      call("/me/profile", ProfileResponse, { method: "PUT", body: JSON.stringify(body) }),
    startOnboarding: (playbookSlug: string) =>
      call("/onboarding/start", StartResponse, {
        method: "POST",
        body: JSON.stringify({ playbookSlug }),
      }),
    submitGoal: (body: {
      text: string;
      answers: { question: string; answer: string }[];
      round: number;
    }) => call("/onboarding/goal", GoalResponse, { method: "POST", body: JSON.stringify(body) }),
    confirmGoal: (goal: ReviewedGoal) =>
      send("PUT", "/onboarding/goal", z.object({ goal: ReviewedGoal }), goal),
    getSources: () => call("/onboarding/sources", Sources),
    startLeetcode: (username: string) =>
      send("POST", "/onboarding/connections/leetcode", Sources, { username }),
    verifyLeetcode: () => send("POST", "/onboarding/connections/leetcode/verify", Sources),
    connectGithub: () => send("POST", "/onboarding/connections/github", Sources),
    saveRepo: (repo: string) =>
      send("PUT", "/onboarding/connections/github/repo", Sources, { repo }),
    addMaterial: (body: { title: string; size: number; domains: string[] }) =>
      send("POST", "/onboarding/materials", UploadResponse, body),
    outlineMaterial: (id: string) =>
      send("POST", `/onboarding/materials/${encodeURIComponent(id)}/outline`, Sources),
    removeMaterial: (id: string) =>
      send("DELETE", `/onboarding/materials/${encodeURIComponent(id)}`, Sources),
    buildRoadmap: () => send("POST", "/onboarding/roadmap", Sources),
    getPlacement: () => call("/onboarding/placement", Placement),
    startPlacement: () => send("POST", "/onboarding/placement", Placement),
    submitPlacement: (body: PlacementSubmit) =>
      send("POST", "/onboarding/placement/submit", Placement, body),
    getSchedule: () => call("/onboarding/schedule", Schedule),
    saveSchedule: (body: ScheduleInput) => send("PUT", "/onboarding/schedule", Schedule, body),
    estimateHours: () => send("POST", "/onboarding/schedule/estimate", Schedule),
    extendDeadline: (deadline: string) =>
      send("PUT", "/onboarding/schedule/deadline", Schedule, { deadline }),
    getBlocking: () => call("/onboarding/blocking", Blocking),
    saveBlocking: (body: BlockingInput) => send("PUT", "/onboarding/blocking", Blocking, body),
    getSummary: () => call("/onboarding/sign", Summary),
    sign: (version: string, sentence: string) =>
      send("POST", "/onboarding/sign", z.object({ contractId: z.string() }), { version, sentence }),
  };
}
export type ApiClient = ReturnType<typeof createApiClient>;
