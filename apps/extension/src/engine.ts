import { DEFAULT_LOCALE, EXTENSION, RULES } from "@repo/config";
import {
  type BlockPolicy,
  type Enforcement,
  type EnforcementSnapshot,
  enforceAt,
  type Instant,
  isDomainBlocked,
  isRepeat,
  leisureTab,
  notices,
  type OffTaskReport,
  type OpenTab,
  offTask,
  tickBudget,
  voidedSince,
} from "@repo/core";
import { noticeText, type Shown } from "./notice";
import { buildRules, hostOf, movedTo, openedHost, type Rule } from "./rules";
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
  /** Visits that the server has not taken yet (SIG-04). */
  offTask: OffTaskReport[];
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
  notify: (key: string, message: string) => Promise<void>;
  /** The page that opens when the extension is removed; null for none (SIG-09). */
  setExit: (uninstallToken: string | null) => Promise<void>;
  newId: () => string;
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
/** Far more than can be due at one time. */
const KEYS_KEPT = 100;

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
    const minuted = { ...(await counted(s)), tickedAt: platform.now() };
    const next = visited(minuted, await watchedHosts());
    if (next !== minuted) return reported(next);
    return age(next) >= SYNC_MS - SLACK_MS ? synced(next) : next;
  }

  const watchedHosts = async () =>
    (await platform.tabs()).flatMap((t) => (t.watching ? (hostOf(t.url) ?? []) : []));

  /** SIG-01, SIG-03: which of the hosts are new visits off task. */
  function offTaskNow(s: Stored, hosts: string[]) {
    const snapshot = current(s);
    if (snapshot === null) return [];
    const at = serverTime(s);
    const found: { sessionId: string; domain: string; at: Instant }[] = [];
    for (const host of hosts) {
      const hit = offTask(snapshot, alwaysAllow, host, at);
      if (hit === null) continue;
      // Every sync drops the visits of a session that is over, so these are all of this one.
      if (!isRepeat([...s.offTask, ...found], { ...hit, at })) found.push({ ...hit, at });
    }
    return found;
  }

  /** The same state if there is nothing to add. */
  function visited(s: Stored, hosts: string[]): Stored {
    const found = offTaskNow(s, hosts).map((v) => ({ ...v, id: platform.newId(), sent: false }));
    if (found.length === 0) return s;
    return { ...s, offTask: [...s.offTask, ...found].slice(-EXTENSION.OFFTASK_BATCH) };
  }

  /** A visit is reported at once (SIG-05), and kept first: the browser may close meanwhile. */
  async function reported(s: Stored): Promise<Stored> {
    await platform.save(s);
    return synced(s);
  }

  /** Counts visits to these hosts, if they are any. */
  async function look(hosts: string[]): Promise<void> {
    // Most tabs are none, and need no write.
    if (hosts.length === 0 || offTaskNow(await load(), hosts).length === 0) return;
    await change(
      async (s) => {
        // Another event may have been faster.
        const next = visited(s, hosts);
        return next === s ? s : reported(next);
      },
      () => undefined,
    );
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
    const reports = before.offTask.filter((v) => !v.sent);
    let answer: { status: number; json: unknown };
    try {
      answer = await platform.sync(before.connection.token, {
        incognitoAllowed: await platform.incognitoAllowed(),
        usage: before.minutes,
        offTask: reports.map(({ id, domain, at }) => ({ id, domain, at })),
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
      // What the server cannot read must not be sent for ever.
      return answer.status === 400 ? { ...s, offTask: [] } : s;
    }
    const { now, snapshot, board, locale } = parsed.data;
    const open = new Set(snapshot?.sessions.filter((x) => x.endedAt === null).map((x) => x.id));
    return {
      ...s,
      snapshot,
      board,
      offTask: s.offTask.flatMap((v) => (open.has(v.sessionId) ? { ...v, sent: true } : [])),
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
    await platform.show(tabId, movedTo(platform.blockedPage, host)).catch(() => undefined);
  }

  /** Rules for pages that open, and a look at those that are open already (EXT-08). */
  async function apply(s: Stored): Promise<Stored> {
    const { policy } = enforce(s);
    const rules = buildRules(policy, platform.blockedPage);
    // Removing the extension ends a contract only while there is one (SIG-09).
    const active = s.snapshot?.contractStatus === "active";
    const exit = active ? (s.connection?.uninstallToken ?? null) : null;
    const key = JSON.stringify([rules, exit]);
    if (key !== s.applied) {
      await platform.setRules(rules);
      await platform.setExit(exit);
    }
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

  /** SIG-07: what is due and was not shown yet. */
  async function announced(s: Stored, before: Stored): Promise<Stored> {
    const snapshot = current(s);
    if (snapshot === null) return s;
    const now = serverTime(s);
    const found = [
      ...counts(s, snapshot),
      ...voidedSince(before.snapshot, snapshot),
      ...notices(snapshot, now),
    ];
    const due = found.filter(
      ({ key }, i) => !s.noticed.includes(key) && found.findIndex((n) => n.key === key) === i,
    );
    if (due.length === 0) return s;
    const around = { board: s.board, now, tz: snapshot.days[0]?.tz ?? "UTC" };
    for (const n of due)
      await platform
        .notify(n.key, noticeText(s.locale ?? DEFAULT_LOCALE, n, around))
        .catch((error: unknown) => failed("notice", error));
    return { ...s, noticed: [...s.noticed, ...due.map((n) => n.key)].slice(-KEYS_KEPT) };
  }

  /** The visits of the open session, with the count that the server knows or will know. */
  function counts(s: Stored, snapshot: EnforcementSnapshot): Shown[] {
    return s.offTask.flatMap(({ id, domain, sessionId, sent }, i) => {
      const session = snapshot.sessions.find((x) => x.id === sessionId && x.endedAt === null);
      if (session === undefined) return [];
      const waiting = s.offTask.slice(0, i + 1).filter((v) => !v.sent).length;
      const count = session.violationCount + (sent ? 0 : waiting);
      // The server took none, or the session is lost already.
      if (count === 0 || count > RULES.OFFTASK_VOID_THRESHOLD) return [];
      return [{ kind: "off_task" as const, key: `off_task:${id}`, domain, count }];
    });
  }

  const failed = (what: string, error: unknown) =>
    platform.log(`${what} failed: ${error instanceof Error ? error.message : "unknown"}`);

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
        failed("rules", error);
      }
      after = await announced(after, before);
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
            canExit: connection?.uninstallToken != null,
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
      const host = openedHost(url, platform.blockedPage);
      if (host === null) return;
      // A video list in the background goes from one address to the next by itself (SIG-02).
      const watching = (await platform.tabs()).some((t) => t.id === tabId && t.watching);
      if (watching) await look([host]);
    },
    /** Another tab or window came to the front (SIG-02). */
    activated: async (): Promise<void> => {
      await wake();
      await look(await watchedHosts());
    },
  };
}
export type Engine = ReturnType<typeof createEngine>;
