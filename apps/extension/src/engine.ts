import { EXTENSION } from "@repo/config";
import {
  type BlockPolicy,
  type Enforcement,
  type EnforcementSnapshot,
  enforceAt,
  type Instant,
  isDomainBlocked,
  leisureTab,
  type OpenTab,
  tickBudget,
} from "@repo/core";
import { buildRules, hostOf, type Rule } from "./rules";
import {
  EMPTY,
  type InsideMessage,
  type OutsideMessage,
  Stored,
  SyncAnswer,
  type View,
} from "./schemas";

export type Tab = { id: number; url: string | undefined; watching: boolean; audible: boolean };
export type SyncBody = {
  incognitoAllowed: boolean;
  usage: { date: string; minutes: number }[];
};
/** The browser and the network, so that the rest can be tested without them. */
export type Platform = {
  now: () => number;
  load: () => Promise<unknown>;
  save: (stored: Stored) => Promise<void>;
  /** Starts the alarm of every minute again. */
  schedule: () => Promise<void>;
  setRules: (rules: Rule[]) => Promise<void>;
  tabs: () => Promise<Tab[]>;
  show: (tabId: number, url: string) => Promise<void>;
  incognitoAllowed: () => Promise<boolean>;
  /** Rejects when there is no network; a server that is silent for too long gives a status. */
  sync: (token: string, body: SyncBody) => Promise<{ status: number; json: unknown }>;
  blockedPage: string;
  log: (message: string) => void;
};

const MINUTE_MS = 60_000;
const SYNC_MS = EXTENSION.SYNC_MIN * MINUTE_MS;
/** Alarms come a little early or late; two within this time are one minute. */
const SLACK_MS = 10_000;
/** A page of the extension asks the server again after this time, so reloading it costs nothing. */
const FRESH_MS = 15_000;
/** Days of minutes that are kept and reported. */
const DAYS_KEPT = 3;

const FREE: Enforcement = {
  status: "FREE",
  policy: { kind: "none" },
  date: null,
  endsAt: null,
  usedMin: 0,
};

/** The snapshot with the minutes that were counted here since (EXT-07). */
function current({ snapshot, minutes }: Stored): EnforcementSnapshot | null {
  if (snapshot === null) return null;
  const known = new Map(snapshot.usage.map((u) => [u.date, u]));
  for (const { date, minutes: own } of minutes) {
    const { usedMin, deviceMin } = known.get(date) ?? { usedMin: 0, deviceMin: 0 };
    known.set(date, { date, deviceMin, usedMin: usedMin + Math.max(0, own - deviceMin) });
  }
  return { ...snapshot, usage: [...known.values()] };
}

/** Rules-spec §22. Core decides; this keeps the snapshot, the clock and the rules of the browser. */
export function createEngine(platform: Platform, alwaysAllow: string[]) {
  const serverTime = (s: Stored): Instant => new Date(platform.now() + s.offset).toISOString();

  function enforce(s: Stored): Enforcement {
    const snapshot = current(s);
    return snapshot === null ? FREE : enforceAt(snapshot, alwaysAllow, serverTime(s));
  }

  async function load(): Promise<Stored> {
    const stored = Stored.safeParse((await platform.load()) ?? {});
    if (stored.success) return stored.data;
    // Written by another version: keep the connection if it can be read, and ask again for the rest.
    const { connection } = Stored.shape;
    const old = (await platform.load()) as { connection?: unknown };
    const kept = connection.safeParse(old.connection ?? null);
    return { ...EMPTY, connection: kept.success ? kept.data : null };
  }

  /**
   * Somebody set the clock back: server time goes on from where it was. The next sync puts it right.
   */
  function steady(s: Stored): Stored {
    const now = platform.now();
    if (now + s.offset >= s.reached - SLACK_MS) return { ...s, reached: now + s.offset };
    return { ...s, offset: s.reached - now, triedAt: null };
  }

  /** The minutes stopped: the computer slept, or its clock went back and the alarm waits for it. */
  function missed({ connection, tickedAt }: Stored): boolean {
    if (connection === null) return false;
    const since = tickedAt === null ? Number.POSITIVE_INFINITY : platform.now() - tickedAt;
    return since < -SLACK_MS || since > 2 * MINUTE_MS;
  }

  async function minute(s: Stored): Promise<Stored> {
    const next = { ...(await counted(s)), tickedAt: platform.now() };
    return age(next) >= SYNC_MS - SLACK_MS ? synced(next) : next;
  }

  async function wake(): Promise<void> {
    if (!missed(await load())) return;
    await platform.schedule();
    // Another event may have been faster.
    await change(
      async (s) => (missed(s) ? minute(s) : s),
      () => undefined,
    );
  }

  async function synced(before: Stored): Promise<Stored> {
    if (before.connection === null) return before;
    let answer: { status: number; json: unknown };
    try {
      answer = await platform.sync(before.connection.token, {
        incognitoAllowed: await platform.incognitoAllowed(),
        usage: before.minutes,
      });
    } catch {
      return before; // Offline: the snapshot stays (EXT-04).
    }
    const s = { ...before, triedAt: platform.now() };
    // The server does not know this device any more (EXT-10).
    if (answer.status === 401) return { ...EMPTY, applied: s.applied };
    const parsed = SyncAnswer.safeParse(answer.json);
    if (answer.status !== 200 || !parsed.success) {
      platform.log(`sync failed: ${answer.status}`);
      return s;
    }
    const { now, snapshot, board, locale } = parsed.data;
    return {
      ...s,
      snapshot,
      board,
      locale: locale ?? s.locale,
      offset: Date.parse(now) - platform.now(),
      syncedAt: platform.now(),
      reached: Date.parse(now),
    };
  }

  /** Since the server was asked. One that fails is not asked more often than one that works. */
  const age = (s: Stored) =>
    s.triedAt === null ? Number.POSITIVE_INFINITY : Math.abs(platform.now() - s.triedAt);

  async function move(tabId: number, url: string | undefined, policy: BlockPolicy) {
    const host = hostOf(url);
    if (host === null || !isDomainBlocked(policy, host)) return;
    // The tab may be gone by now.
    await platform
      .show(tabId, `${platform.blockedPage}?d=${encodeURIComponent(host)}`)
      .catch(() => undefined);
  }

  /** Rules for pages that open, and a look at those that are open already (EXT-08). */
  async function apply(s: Stored): Promise<Stored> {
    const { policy } = enforce(s);
    const rules = buildRules(policy, platform.blockedPage);
    const key = JSON.stringify(rules);
    if (key !== s.applied) await platform.setRules(rules);
    if (policy.kind !== "none")
      for (const tab of await platform.tabs()) await move(tab.id, tab.url, policy);
    return { ...s, applied: key };
  }

  /** EXT-06: this minute, if it was a leisure minute. */
  async function counted(s: Stored): Promise<Stored> {
    const now = platform.now();
    if (s.countedAt !== null && Math.abs(now - s.countedAt) < MINUTE_MS - SLACK_MS) return s;
    const { status, date } = enforce(s);
    if (status !== "BUDGET" || date === null || s.snapshot === null) return s;
    const open = (await platform.tabs()).flatMap(({ url, watching, audible }): OpenTab[] => {
      const host = hostOf(url);
      return host === null ? [] : [{ host, watching, audible }];
    });
    const own = s.minutes.find((m) => m.date === date);
    const before = own?.minutes ?? s.snapshot.usage.find((u) => u.date === date)?.deviceMin ?? 0;
    const minutes = tickBudget(status, leisureTab(open, s.snapshot.lists, alwaysAllow), before);
    if (minutes === before) return s;
    const others = s.minutes.filter((m) => m.date !== date);
    return {
      ...s,
      countedAt: now,
      minutes: [...others, { date, minutes }].slice(-DAYS_KEPT),
    };
  }

  // One change at a time: an alarm and a message may arrive together.
  let last: Promise<unknown> = Promise.resolve();
  function change<T>(
    step: (s: Stored) => Promise<Stored>,
    result: (s: Stored) => T | Promise<T>,
  ): Promise<T> {
    const run = async () => {
      const before = steady(await load());
      let after = await step(before);
      try {
        after = await apply(after);
      } catch (error) {
        // Tried again in a minute, because `applied` was not changed.
        platform.log(`rules failed: ${error instanceof Error ? error.message : "unknown"}`);
      }
      await platform.save(after);
      return result(after);
    };
    const next = last.then(run, run);
    last = next.catch(() => undefined);
    return next;
  }

  async function view(s: Stored, host: string | null): Promise<View> {
    const { status, policy, endsAt, usedMin } = enforce(s);
    return {
      now: serverTime(s),
      connected: s.connection !== null,
      incognitoAllowed: await platform.incognitoAllowed(),
      locale: s.locale,
      status,
      endsAt,
      tz: s.snapshot?.days[0]?.tz ?? null,
      hostBlocked: host !== null && isDomainBlocked(policy, host),
      usedMin,
      budgetMin: s.snapshot?.budgetMin ?? 0,
      board: s.board,
    };
  }

  return {
    /** The browser or the extension started: trust nothing that was applied before. */
    start: () =>
      change(
        (s) => synced({ ...s, applied: null, tickedAt: platform.now() }),
        () => undefined,
      ),
    /** Every minute. */
    tick: () => change(minute, () => undefined),
    /** Any sign of life of the browser: catches up if the minutes stopped. */
    wake,
    async outside(message: OutsideMessage): Promise<unknown> {
      switch (message.type) {
        case "hello": {
          const { connection } = await load();
          return {
            userId: connection?.userId ?? null,
            deviceId: connection?.deviceId ?? null,
            incognitoAllowed: await platform.incognitoAllowed(),
          };
        }
        case "connect": {
          const { type: _type, ...connection } = message;
          return change(
            (s) => {
              const same = s.connection?.deviceId === connection.deviceId;
              const kept = same ? s : { ...EMPTY, applied: s.applied };
              return synced({
                ...kept,
                connection,
                syncedAt: null,
                tickedAt: platform.now(),
              });
            },
            (s) => ({ ok: s.syncedAt !== null }),
          );
        }
        case "sync":
          return change(synced, (s) => ({ ok: s.connection !== null }));
      }
    },
    inside: ({ host, fresh }: InsideMessage): Promise<View> =>
      fresh
        ? change(
            async (s) => (age(s) < FRESH_MS ? s : synced(s)),
            (s) => view(s, host),
          )
        : load().then((s) => view(s, host)),
    /**
     * A tab got another address. The rules never see a page that comes from the back button or from
     * the site's own service worker (EXT-08).
     */
    navigated: async (tabId: number, url: string): Promise<void> => {
      await wake();
      await move(tabId, url, enforce(await load()).policy);
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;
