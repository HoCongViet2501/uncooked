import { EXTENSION, RULES } from "@repo/config";
import { belongsTo, windowAlerts, windowDuty } from "./alerts";
import { dayAt } from "./days";
import { openDebts } from "./debt";
import { matchesDomain } from "./enforcement";
import type { Output } from "./result";
import { openSession, recordOffTask, type WorkState } from "./session";
import { type EnforcementSnapshot, enforceAt } from "./snapshot";
import { addHours, addMinutes, inHalfOpen, isBefore, toMillis } from "./time";
import type { CoreEvent, Instant, LocalTime, Session, Unlock } from "./types";

/** An off-task visit as a browser reports it. `domain` is an entry of the user's own list. */
export type OffTaskReport = { id: string; domain: string; at: Instant };

/** SIG-01: whether `host` is off-task now, by the entry of the blacklist it falls under. */
export function offTask(
  snapshot: EnforcementSnapshot,
  alwaysAllow: string[],
  host: string,
  now: Instant,
): { sessionId: string; domain: string } | null {
  if (snapshot.contractStatus !== "active") return null;
  const session = openSession(snapshot, now);
  if (session?.id === undefined) return null;
  if (enforceAt(snapshot, alwaysAllow, now).status === "EMERGENCY") return null;
  const task = snapshot.tasks.find((t) => t.id === session.taskId);
  if ([...alwaysAllow, ...(task?.allowedDomains ?? [])].some((d) => matchesDomain(host, d)))
    return null;
  const domain = snapshot.lists.blacklist.find((d) => matchesDomain(host, d));
  return domain === undefined ? null : { sessionId: session.id, domain };
}

/** SIG-03: part of a visit that counted already. */
export function isRepeat(
  seen: Pick<OffTaskReport, "domain" | "at">[],
  visit: Pick<OffTaskReport, "domain" | "at">,
): boolean {
  return seen.some((s) => {
    const apart = Math.abs(toMillis(s.at) - toMillis(visit.at));
    const same = s.domain === visit.domain && apart < EXTENSION.OFFTASK_REPEAT_MIN * 60_000;
    return same || apart < EXTENSION.OFFTASK_TRIP_SEC * 1000;
  });
}

/**
 * SIG-04, SIG-05: takes the visits that belong to the session open at `now`. `seen` are those that
 * were stored for it before. A browser may not know yet that an emergency unlock runs (SIG-01).
 */
export function reportOffTask<S extends WorkState>(
  state: S,
  { blacklist, unlocks }: { blacklist: string[]; unlocks: Unlock[] },
  seen: OffTaskReport[],
  reports: OffTaskReport[],
  now: Instant,
): Output<S> & { accepted: (OffTaskReport & { sessionId: string })[] } {
  const events: CoreEvent[] = [];
  const accepted: (OffTaskReport & { sessionId: string })[] = [];
  let next = state;
  const known = [...seen];
  const unlocked = (at: Instant) =>
    unlocks.some(
      (u) =>
        u.grantedAt !== null && u.expiresAt !== null && inHalfOpen(at, u.grantedAt, u.expiresAt),
    );
  const visits = reports
    .map((r) => (isBefore(now, r.at) ? { ...r, at: now } : r))
    .sort((a, b) => toMillis(a.at) - toMillis(b.at));
  for (const visit of visits) {
    const session = openSession(next, now);
    if (session?.id === undefined) break;
    const allowed = next.tasks.find((t) => t.id === session.taskId)?.allowedDomains ?? [];
    if (
      isBefore(visit.at, session.startedAt) ||
      !blacklist.includes(visit.domain) ||
      unlocked(visit.at) ||
      allowed.some((d) => matchesDomain(visit.domain, d)) ||
      known.some((k) => k.id === visit.id) ||
      isRepeat(known, visit)
    )
      continue;
    const out = recordOffTask(next, visit.domain, visit.at);
    next = out.state;
    events.push(...out.events);
    known.push(visit);
    accepted.push({ ...visit, sessionId: session.id });
  }
  return { state: next, events, accepted };
}

/** What the user is told on the device. A key is shown once (SIG-07). */
export type Notice = { key: string } & (
  | { kind: "window_start"; start: LocalTime }
  /** `since`: the start of the window, or the end of the last session. */
  | { kind: "remind_start" | "late_start" | "idle"; since: Instant }
  | { kind: "session_voided" }
  /** `left`: orders to do after a pass, attempts after a fail. */
  | { kind: "verdict"; verdict: "pass" | "fail"; left: number }
  | { kind: "day_settled"; missed: number; debts: number }
  | { kind: "bankrupt"; endsAt: Instant }
);

const isVoided = (s: Session) =>
  s.endedAt !== null && s.violationCount >= RULES.OFFTASK_VOID_THRESHOLD;
const voidNotice = (s: Session): Notice => ({
  kind: "session_voided",
  key: `session_voided:${s.id}`,
});

/** SIG-08: sessions that were open when this browser last heard of them and are void now. */
export function voidedSince(
  before: EnforcementSnapshot | null,
  after: EnforcementSnapshot | null,
): Notice[] {
  if (before === null || after?.contractStatus !== "active") return [];
  const open = new Set(before.sessions.filter((s) => s.endedAt === null).map((s) => s.id));
  return after.sessions.filter((s) => open.has(s.id) && isVoided(s)).map(voidNotice);
}

const DONE = new Set(["passed", "failed", "cancelled"]);

/** SIG-07, SIG-08: every notice that is due at `now`. */
export function notices(snapshot: EnforcementSnapshot, now: Instant): Notice[] {
  const { tasks, sessions, settled } = snapshot;
  if (snapshot.contractStatus !== "active") return [];
  const today = dayAt(now, snapshot.days);
  const fresh = (at: Instant) => inHalfOpen(now, at, addMinutes(at, EXTENSION.NOTICE_FRESH_MIN));
  const lately = (at: Instant) => inHalfOpen(now, at, addHours(at, EXTENSION.DAY_NOTICE_HOURS));
  const due: Notice[] = [];

  const bankrupt = snapshot.lockdowns.find((l) => l.kind === "bankrupt" && lately(l.startsAt));
  if (bankrupt !== undefined)
    due.push({
      kind: "bankrupt",
      key: `bankrupt:${bankrupt.startsAt}`,
      endsAt: bankrupt.endsAt,
    });
  else if (settled !== null && settled.quota > 0 && lately(settled.at)) {
    const debts = openDebts(tasks);
    due.push({
      kind: "day_settled",
      key: `day_settled:${settled.date}`,
      missed: debts.filter((t) => t.debtSince === settled.date).length,
      debts: debts.length,
    });
  }

  for (const t of tasks)
    for (const s of t.submissions) {
      if (s.verdict === null || s.verdictAt === null || !fresh(s.verdictAt)) continue;
      const left =
        s.verdict === "fail"
          ? Math.max(0, RULES.ATTEMPTS_PER_TASK - s.attemptNo)
          : tasks.filter((x) => !DONE.has(x.status) && belongsTo(x, today)).length;
      const key = `verdict:${t.id}:${s.attemptNo}:${s.verdict}`;
      due.push({ kind: "verdict", key, verdict: s.verdict, left });
    }

  for (const s of sessions)
    if (s.endedAt !== null && isVoided(s) && fresh(s.endedAt)) due.push(voidNotice(s));

  if (enforceAt(snapshot, [], now).status === "EMERGENCY") return due;
  const duty = windowDuty({ today, tasks, sessions }, now);
  if (duty === null) return due;
  const since = duty.window.startsAt;
  if (
    isBefore(now, addMinutes(duty.window.startsAt, RULES.START_REMIND_MIN)) &&
    openSession(snapshot, now) === null &&
    !duty.startedBefore(now)
  )
    due.push({
      kind: "window_start",
      key: `window_start:${duty.key}`,
      start: duty.window.start,
    });
  for (const e of windowAlerts({ today, tasks, sessions }, now)) {
    if (e.type === "REMIND_START")
      due.push({ kind: "remind_start", key: `remind_start:${e.key}`, since });
    if (e.type === "IDLE_REMIND") due.push({ kind: "idle", key: `idle:${e.key}`, since: e.since });
    if (e.type === "VIOLATION" && e.kind === "late_start")
      due.push({ kind: "late_start", key: `late_start:${e.key}`, since });
  }
  return due;
}
