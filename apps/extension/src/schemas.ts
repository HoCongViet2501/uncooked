import { LOCALES } from "@repo/config";
import type { EnforcementSnapshot, EnforcementStatus } from "@repo/core";
import { z } from "zod";

const instant = z.iso.datetime({ offset: true });
const localTime = z.custom<`${number}${number}:${number}${number}`>(
  (v) => typeof v === "string" && /^\d\d:\d\d$/.test(v),
);
const Usage = z.object({ date: z.string(), usedMin: z.number(), deviceMin: z.number() });

/** The rows core needs (EXT-04), as POST /ext/sync gives them. */
const Snapshot = z.object({
  contractStatus: z.enum(["draft", "active", "terminated", "abandoned"]),
  days: z.array(
    z.object({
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
          tasks: z.number(),
        }),
      ),
      quota: z.number(),
      quotaRef: z.number(),
    }),
  ),
  tasks: z.array(
    z.object({
      id: z.string(),
      date: z.string(),
      status: z.enum(["scheduled", "active", "submitted", "passed", "failed", "cancelled"]),
      isDebt: z.boolean(),
      debtSince: z.string().nullable(),
      originTaskId: z.string().nullable(),
      cancelReason: z.enum(["sick", "bankrupt", "appeal"]).nullable(),
      attempts: z.number(),
      createdAt: instant,
      passedAt: instant.nullable(),
      allowedDomains: z.array(z.string()),
      submissions: z.array(
        z.object({
          attemptNo: z.number(),
          submittedAt: instant,
          verdict: z.enum(["pass", "fail"]).nullable(),
          verdictAt: instant.nullable(),
          verifier: z.string().nullable(),
        }),
      ),
      timeboxMin: z.number(),
      quizVersion: z.number(),
    }),
  ),
  sessions: z.array(
    z.object({
      id: z.string(),
      taskId: z.string(),
      startedAt: instant,
      endedAt: instant.nullable(),
      violationCount: z.number(),
      overtimeAt: instant.nullable(),
    }),
  ),
  lockdowns: z.array(
    z.object({ kind: z.enum(["bankrupt", "voluntary"]), startsAt: instant, endsAt: instant }),
  ),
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
  usage: z.array(Usage),
  budgetMin: z.number(),
  lists: z.object({
    blockMode: z.enum(["blacklist", "whitelist"]),
    blacklist: z.array(z.string()),
    whitelist: z.array(z.string()),
  }),
  settled: z.object({ date: z.string(), at: instant, quota: z.number() }).nullable().default(null),
}) satisfies z.ZodType<EnforcementSnapshot>;

const Board = z.object({
  next: z.object({ id: z.string(), title: z.string(), timeboxMin: z.number() }).nullable(),
  debts: z.number(),
  done: z.number(),
  quota: z.number(),
});
const locale = z.enum(LOCALES).nullable();

export const SyncAnswer = z.object({
  now: instant,
  locale,
  snapshot: Snapshot.nullable(),
  board: Board.nullable(),
});
export type SyncAnswer = z.output<typeof SyncAnswer>;

const Minutes = z.object({ date: z.string(), minutes: z.number() });
const Visit = z.object({
  id: z.string(),
  sessionId: z.string(),
  /** The entry of the list, not the host that was opened (SIG-01). */
  domain: z.string(),
  at: instant,
  sent: z.boolean(),
});
/** Everything the extension remembers. The service worker may be stopped at any moment. */
export const Stored = z.object({
  /** Set by the web app (EXT-01). */
  connection: z
    .object({
      userId: z.string(),
      deviceId: z.string(),
      token: z.string(),
      /** Null if an older version connected (SIG-09). */
      uninstallToken: z.string().nullable().default(null),
    })
    .nullable()
    .default(null),
  snapshot: Snapshot.nullable().default(null),
  board: Board.nullable().default(null),
  locale: locale.default(null),
  /** Server clock minus the clock of this computer, in ms (EXT-04). */
  offset: z.number().default(0),
  /** By the clock of this computer. */
  syncedAt: z.number().nullable().default(null),
  /** The last time the server was reached, whatever it said. */
  triedAt: z.number().nullable().default(null),
  tickedAt: z.number().nullable().default(null),
  /** The latest server time this browser went by: it never goes back (EXT-04). */
  reached: z.number().default(0),
  countedAt: z.number().nullable().default(null),
  /** Leisure minutes this browser counted (EXT-06). */
  minutes: z.array(Minutes).default([]),
  /** Off-task visits of the open session; those not sent yet wait for the network (SIG-04). */
  offTask: z.array(Visit).default([]),
  /** Keys of the notices that were shown (SIG-07). */
  noticed: z.array(z.string()).default([]),
  /** The rules and the uninstall page in force, to leave them alone while nothing changes. */
  applied: z.string().nullable().default(null),
});
export type Stored = z.output<typeof Stored>;
export const EMPTY: Stored = Stored.parse({});

const token = z.string().regex(/^[\w-]{43}$/);
/** From the web app only (EXT-10). */
export const OutsideMessage = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("hello") }),
  z.strictObject({
    type: z.literal("connect"),
    userId: z.uuid(),
    deviceId: z.uuid(),
    token,
    /** Opens the uninstall page only (SIG-09). */
    uninstallToken: token.nullable().default(null),
  }),
  /** Something changed on the server: a task, an unlock. */
  z.strictObject({ type: z.literal("sync") }),
]);
export type OutsideMessage = z.output<typeof OutsideMessage>;

/** From the blocked page and the popup. */
export const InsideMessage = z.strictObject({
  type: z.literal("view"),
  host: z.string().nullable(),
  /** Ask the server first. */
  fresh: z.boolean(),
});
export type InsideMessage = z.output<typeof InsideMessage>;

const STATUSES = [
  "LOCKDOWN_WHITELIST",
  "LOCKDOWN_BANKRUPT",
  "EMERGENCY",
  "DEBT_LOCK",
  "WINDOW_LOCK",
  "BUDGET",
  "FREE",
] as const satisfies EnforcementStatus[];
/** What the pages of the extension show. */
export const View = z.object({
  /** By the clock of the server (EXT-04). */
  now: instant,
  connected: z.boolean(),
  incognitoAllowed: z.boolean(),
  locale,
  status: z.enum(STATUSES),
  endsAt: instant.nullable(),
  tz: z.string().nullable(),
  /** Whether the host that was asked about is blocked now. */
  hostBlocked: z.boolean(),
  usedMin: z.number(),
  budgetMin: z.number(),
  board: Board.nullable(),
});
export type View = z.output<typeof View>;
