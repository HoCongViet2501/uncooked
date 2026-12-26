import type { Locale } from "@repo/config";
import {
  type ContractChange,
  type ContractSetup,
  type DayPlanState,
  expandBlocklist,
  LEVELS,
  type ScheduleWindow,
  type SettleInput,
  type Weekday,
} from "@repo/core";
import { z } from "zod";

/** Postgres writes "+00:00" inside jsonb; core and the clients use "Z". */
export const instant = z.string().transform((s, ctx) => {
  const at = new Date(s);
  if (!Number.isNaN(at.getTime())) return at.toISOString();
  ctx.addIssue({ code: "custom", message: "not an instant" });
  return z.NEVER;
});
const localTime = z.string().regex(/^\d\d:\d\d$/) as unknown as z.ZodType<ScheduleWindow["start"]>;
const weekday = z.number().int().min(1).max(7) as unknown as z.ZodType<Weekday>;

/** Hours of a weekday. */
export const Span = z.object({ weekday, start: localTime, end: localTime });

export const Day = z.object({
  date: z.string(),
  tz: z.string(),
  startsAt: instant,
  endsAt: instant,
  windows: z.array(
    z.object({
      id: z.string(),
      start: localTime,
      end: localTime,
      startsAt: instant,
      endsAt: instant,
      tasks: z.number().int(),
    }),
  ),
  quota: z.number().int(),
  quotaRef: z.number().int(),
  planAfter: instant.nullable(),
  plannedAt: instant.nullable(),
  settledAt: instant.nullable(),
  quotaMet: z.boolean().nullable(),
  streakAfter: z.number().int().nullable(),
});

export const Contract = z.object({
  contractId: z.string(),
  userId: z.string(),
  revision: z.number().int(),
  signedAt: instant,
  playbook: z.object({ slug: z.string(), version: z.number().int() }),
  goal: z.unknown(),
  level: z.string().nullable(),
  deadline: z.string(),
  tasksPerHour: z.number(),
  budgetMin: z.number(),
  blockMode: z.enum(["blacklist", "whitelist"]),
  timezone: z.string(),
  locale: z.enum(["vi", "en"]),
  blocklist: z
    .object({
      presets: z.array(z.string()),
      custom: z.array(z.string()),
      whitelist: z.array(z.string()),
    })
    .nullable(),
  schedule: z.array(Span.extend({ id: z.string() })),
  // Written only by the API from core's own output, so the ops are not checked again here.
  changes: z.array(
    z.object({
      id: z.string(),
      group: z.enum(["schedule", "blocking"]),
      kind: z.enum(["tighten", "relax"]),
      ops: z.array(
        z.custom<ContractChange["ops"][number]>(
          (op) => z.looseObject({ op: z.string() }).safeParse(op).success,
        ),
      ),
      requestedAt: instant,
      effectiveAt: instant,
      appliedAt: instant.nullable(),
      cancelledAt: instant.nullable(),
    }),
  ),
  timezoneChanges: z.array(
    z.object({
      id: z.string(),
      fromTz: z.string(),
      toTz: z.string(),
      requestedAt: instant,
      effectiveAt: instant,
    }),
  ),
});

export const RestDays = z.array(
  z.object({
    id: z.string(),
    date: z.string(),
    kind: z.enum(["planned", "sick"]),
    status: z.enum(["approved", "cancelled"]),
    requestedAt: instant,
  }),
);
const TaskStatus = z.enum(["scheduled", "active", "submitted", "passed", "failed", "cancelled"]);

export const TaskRow = z.object({
  id: z.string(),
  date: z.string(),
  status: TaskStatus,
  isDebt: z.boolean(),
  debtSince: z.string().nullable(),
  originTaskId: z.string().nullable(),
  cancelReason: z.enum(["sick", "bankrupt", "appeal"]).nullable(),
  attempts: z.number().int(),
  createdAt: instant,
  passedAt: instant.nullable(),
  allowedDomains: z.array(z.string()),
  timeboxMin: z.number().int(),
  quizVersion: z.number().int(),
  submissions: z.array(
    z.object({
      attemptNo: z.number().int(),
      submittedAt: instant,
      verdict: z.enum(["pass", "fail"]).nullable(),
      verdictAt: instant.nullable(),
      verifier: z.string().nullable(),
    }),
  ),
});
export const Sessions = z.array(
  z.object({
    id: z.string(),
    taskId: z.string(),
    startedAt: instant,
    endedAt: instant.nullable(),
    violationCount: z.number().int(),
    overtimeAt: instant.nullable(),
  }),
);
export const Appeals = z.array(
  z.object({
    id: z.string(),
    taskId: z.string(),
    attemptNo: z.number().int(),
    requestedAt: instant,
    result: z.enum(["won", "lost"]).nullable(),
    resolvedAt: instant.nullable(),
  }),
);

const Settlement = Contract.extend({
  streak: z.object({ current: z.number().int(), best: z.number().int() }),
  day: Day,
  restDays: RestDays,
  tasks: z.array(TaskRow),
  sessions: Sessions,
  unlocks: z.array(
    z.object({
      id: z.string(),
      status: z.enum(["pending", "granted", "expired"]),
      requestedAt: instant,
      eligibleAt: instant,
      grantedAt: instant.nullable(),
      expiresAt: instant.nullable(),
    }),
  ),
  appeals: Appeals,
});

/** The signed terms with their changes, as core reads them (CHG-11, TZ-01). */
export function contractSetup(c: z.output<typeof Contract>): Omit<ContractSetup, "restDays"> {
  // Checked when it was signed. A preset may have grown since, and that only blocks more.
  const lists = expandBlocklist({
    presets: [],
    custom: [],
    whitelist: [],
    ...c.blocklist,
    blockMode: c.blockMode,
  });
  return {
    userId: c.userId,
    terms: {
      base: {
        schedule: c.schedule,
        tasksPerHour: c.tasksPerHour,
        deadline: c.deadline,
        goal: c.goal,
        playbook: c.playbook,
        blockMode: c.blockMode,
        blacklist: lists.blacklist,
        whitelist: lists.whitelist,
        budgetMin: c.budgetMin,
        extra: { level: c.level },
      },
      changes: c.changes,
    },
    // The profile may already show the new zone; the changes start from the first old one.
    timezone: { base: c.timezoneChanges[0]?.fromTz ?? c.timezone, changes: c.timezoneChanges },
  };
}

export type LoadedSettlement = {
  revision: number;
  setup: ContractSetup;
  /** New ledger, lockdown and discipline entries only: core appends to what it gets. */
  settle: SettleInput;
};

/** jsonb of load_settlement (CLAUDE.md: Zod at every boundary). */
export function parseSettlement(value: unknown): LoadedSettlement {
  const s = Settlement.parse(value);
  return {
    revision: s.revision,
    setup: { ...contractSetup(s), restDays: s.restDays },
    settle: {
      day: s.day,
      tasks: s.tasks,
      sessions: s.sessions,
      unlocks: s.unlocks,
      appeals: s.appeals,
      streak: s.streak,
      ledger: [],
      lockdowns: [],
      discipline: [],
    },
  };
}

const Goal = z.object({ statement: z.string(), metric: z.string(), target: z.string() });
const Chapter = z.object({
  id: z.string(),
  title: z.string(),
  topics: z.array(z.string()),
  pages: z.tuple([z.number(), z.number()]).nullable(),
});
const Planning = Contract.extend({
  day: Day,
  firstDay: z.string(),
  weakAreas: z.array(z.string()),
  roadmap: z.array(
    z.object({ title: z.string(), items: z.array(z.string()), chapterIds: z.array(z.string()) }),
  ),
  materials: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      domains: z.array(z.string()),
      outline: z.object({ chapters: z.array(Chapter) }).nullable(),
    }),
  ),
  history: z.array(
    z.object({
      taskType: z.string(),
      candidateId: z.string().nullable(),
      title: z.string(),
      date: z.string(),
      status: TaskStatus,
      isDebt: z.boolean(),
      passedAt: instant.nullable(),
      overtime: z.boolean(),
    }),
  ),
});

export type LoadedPlanning = Pick<
  z.output<typeof Planning>,
  "firstDay" | "weakAreas" | "roadmap" | "materials" | "history"
> & {
  day: DayPlanState;
  locale: Locale;
  setup: Omit<ContractSetup, "restDays">;
};

/** jsonb of load_planning. */
export function parsePlanning(value: unknown): LoadedPlanning {
  const p = Planning.parse(value);
  const { day, locale, firstDay, weakAreas, roadmap, materials, history } = p;
  return { day, locale, firstDay, weakAreas, roadmap, materials, history, setup: contractSetup(p) };
}

export const parseGoal = (goal: unknown) => Goal.safeParse(goal).data ?? null;
export const parseLevel = (level: unknown) => z.enum(LEVELS).catch("beginner").parse(level);
