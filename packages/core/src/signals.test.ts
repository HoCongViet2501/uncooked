import { describe, expect, it } from "vitest";
import { isRepeat, type Notice, notices, offTask, reportOffTask, voidedSince } from "./signals";
import type { EnforcementSnapshot } from "./snapshot";
import { makeDay, makeTask, passed } from "./testing";
import { addHours, addMinutes } from "./time";
import type { Session, Task, Unlock } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const START = "2026-12-07T13:00:00.000Z"; // 20:00 in Vietnam, window until 21:00
const at = (min: number) => addMinutes(START, min);
const APP = ["app.test"];
const LIST = ["youtube.com", "reddit.com"];
const ON = { blacklist: LIST, unlocks: [] };

const active = (over: Partial<Task> = {}) => makeTask({ id: "t", status: "active", ...over });
const session = (over: Partial<Session> = {}): Session => ({
  id: "s",
  taskId: "t",
  startedAt: at(0),
  endedAt: null,
  violationCount: 0,
  overtimeAt: null,
  ...over,
});
const snapshot = (over: Partial<EnforcementSnapshot> = {}): EnforcementSnapshot => ({
  contractStatus: "active",
  days: [makeDay("2026-12-07", VN)],
  tasks: [active()],
  sessions: [session()],
  lockdowns: [],
  unlocks: [],
  usage: [],
  budgetMin: 60,
  lists: { blockMode: "blacklist", blacklist: LIST, whitelist: [] },
  settled: null,
  ...over,
});
const unlock: Unlock = {
  id: "u",
  status: "granted",
  requestedAt: at(-30),
  eligibleAt: at(0),
  grantedAt: at(0),
  expiresAt: at(15),
};

describe("offTask", () => {
  it("SIG-01: a listed site during a session, by its entry in the list", () => {
    const hit = { sessionId: "s", domain: "youtube.com" };
    expect(offTask(snapshot(), APP, "youtube.com", at(5))).toEqual(hit);
    expect(offTask(snapshot(), APP, "M.YouTube.com.", at(5))).toEqual(hit);
    expect(offTask(snapshot(), APP, "notyoutube.com", at(5))).toBeNull();
  });

  it("SIG-01: unknown sites never count, also in whitelist mode", () => {
    const lists = { blockMode: "whitelist" as const, blacklist: LIST, whitelist: ["docs.test"] };
    expect(offTask(snapshot({ lists }), APP, "example.com", at(5))).toBeNull();
    expect(offTask(snapshot({ lists }), APP, "reddit.com", at(5))?.domain).toBe("reddit.com");
  });

  it("SIG-01: not what the task needs, what is always open, or an emergency", () => {
    const task = active({ allowedDomains: ["youtube.com"] });
    expect(offTask(snapshot({ tasks: [task] }), APP, "youtube.com", at(5))).toBeNull();
    expect(offTask(snapshot(), ["youtube.com"], "youtube.com", at(5))).toBeNull();
    const emergency = snapshot({ unlocks: [unlock] });
    expect(offTask(emergency, APP, "youtube.com", at(5))).toBeNull();
    expect(offTask(emergency, APP, "youtube.com", at(16))).not.toBeNull();
  });

  it("SIG-01, SESS-06: outside the window too, but never without an open session", () => {
    const early = snapshot({ sessions: [session({ startedAt: at(-120) })] });
    expect(offTask(early, APP, "youtube.com", at(-110))).not.toBeNull();
    // Timebox 35: the session lapses after 70 minutes.
    expect(offTask(early, APP, "youtube.com", at(-50))).toBeNull();
    expect(offTask(snapshot({ sessions: [] }), APP, "youtube.com", at(5))).toBeNull();
    const over = snapshot({ contractStatus: "terminated" });
    expect(offTask(over, APP, "youtube.com", at(5))).toBeNull();
  });
});

describe("reportOffTask", () => {
  const state = (over: { tasks?: Task[]; sessions?: Session[] } = {}) => ({
    tasks: [active()],
    sessions: [session()],
    ...over,
  });
  const visit = (id: string, min: number, domain = "youtube.com") => ({ id, domain, at: at(min) });

  it("SIG-04: counts new visits of the open session, oldest first", () => {
    const out = reportOffTask(state(), ON, [], [visit("b", 6, "reddit.com"), visit("a", 5)], at(7));
    expect(out.accepted).toEqual([
      { ...visit("a", 5), sessionId: "s" },
      { ...visit("b", 6, "reddit.com"), sessionId: "s" },
    ]);
    expect(out.state.sessions[0]).toMatchObject({ violationCount: 2, endedAt: null });
    expect(out.events.map((e) => e.type)).toEqual(["VIOLATION", "VIOLATION"]);
  });

  it("SIG-04: the same id counts once, whether it was stored or comes twice", () => {
    const known = { ...visit("a", 1) };
    const s = state();
    const again = reportOffTask(s, ON, [known], [known], at(20));
    expect(again).toEqual({ state: s, events: [], accepted: [] });
    // The same id with another time and site is no new visit either.
    const twice = [visit("x", 10), visit("x", 18, "reddit.com")];
    expect(reportOffTask(s, ON, [], twice, at(20)).accepted).toHaveLength(1);
  });

  it("SIG-04: not before this session, not another site, not without a session", () => {
    const none = (s: ReturnType<typeof state>, v: ReturnType<typeof visit>) =>
      expect(reportOffTask(s, ON, [], [v], at(20))).toEqual({
        state: s,
        events: [],
        accepted: [],
      });
    none(state(), visit("a", -1));
    none(state(), visit("a", 5, "example.com"));
    none(state(), visit("a", 5, "m.youtube.com"));
    none(state({ sessions: [session({ endedAt: at(10) })] }), visit("a", 5));
    none(state({ tasks: [active({ allowedDomains: ["youtube.com"] })] }), visit("a", 5));
  });

  it("SIG-01, SIG-04: not while an emergency unlock ran, which the browser may not know", () => {
    const visits = [visit("a", 1), visit("b", 9), visit("c", 14), visit("d", 20)];
    const open = { ...unlock, grantedAt: at(2), expiresAt: at(14) };
    const waiting = { ...unlock, status: "pending" as const, grantedAt: null, expiresAt: null };
    const taken = (unlocks: Unlock[]) =>
      reportOffTask(state(), { blacklist: LIST, unlocks }, [], visits, at(21)).accepted.map(
        (v) => v.id,
      );
    expect(taken([open])).toEqual(["a", "c", "d"]);
    expect(taken([{ ...open, status: "expired" }])).toEqual(["a", "c", "d"]);
    expect(taken([waiting])).toEqual(["a", "b", "c"]);
  });

  it("SIG-04: a time in the future counts as now", () => {
    const { accepted } = reportOffTask(state(), ON, [], [visit("a", 30)], at(5));
    expect(accepted[0]?.at).toBe(at(5));
  });

  it("SIG-03: the same site within 5 minutes counts once, another browser included", () => {
    expect(isRepeat([visit("a", 0)], visit("b", 4))).toBe(true);
    expect(isRepeat([visit("a", 4)], visit("b", 0))).toBe(true);
    expect(isRepeat([visit("a", 0)], visit("b", 5))).toBe(false);
    expect(isRepeat([visit("a", 0)], visit("b", 1, "reddit.com"))).toBe(false);
    // One site that sends the browser on to another (twitter.com, x.com) is one visit.
    const soon = { id: "b", domain: "reddit.com", at: "2026-12-07T13:00:29.000Z" };
    expect(isRepeat([visit("a", 0)], soon)).toBe(true);
    expect(isRepeat([visit("a", 0)], { ...soon, at: "2026-12-07T13:00:30.000Z" })).toBe(false);
    const out = reportOffTask(
      state({ sessions: [session({ violationCount: 1 })] }),
      ON,
      [visit("a", 0)],
      [visit("b", 4), visit("c", 6), visit("d", 8)],
      at(9),
    );
    expect(out.accepted.map((v) => v.id)).toEqual(["c"]);
  });

  it("SIG-05, SESS-05: the third visit voids the session at that moment; later ones are dropped", () => {
    const out = reportOffTask(
      state({ sessions: [session({ violationCount: 2 })] }),
      ON,
      [],
      [visit("c", 12), visit("d", 13, "reddit.com")],
      at(20),
    );
    expect(out.accepted.map((v) => v.id)).toEqual(["c"]);
    expect(out.state.sessions[0]).toMatchObject({ violationCount: 3, endedAt: at(12) });
    expect(out.state.tasks[0]).toMatchObject({ status: "scheduled", attempts: 0 });
    expect(out.events.map((e) => e.type)).toEqual(["VIOLATION", "SESSION_VOIDED"]);
  });
});

describe("notices", () => {
  const kinds = (s: EnforcementSnapshot, now: string) => notices(s, now).map((n) => n.kind);
  const waiting = (over: Partial<EnforcementSnapshot> = {}) =>
    snapshot({ tasks: [makeTask({ id: "t" })], sessions: [], ...over });

  it("SIG-07, SESS-02, SESS-03: start, reminder and late start, one after the other", () => {
    expect(kinds(waiting(), at(-1))).toEqual([]);
    expect(notices(waiting(), at(0))).toEqual([
      { kind: "window_start", key: "window_start:2026-12-07:d1", start: "20:00" },
    ]);
    expect(kinds(waiting(), at(14))).toEqual(["window_start"]);
    expect(notices(waiting(), at(15))).toEqual([
      { kind: "remind_start", key: "remind_start:2026-12-07:d1", since: START },
    ]);
    expect(notices(waiting(), at(30))).toEqual([
      { kind: "late_start", key: "late_start:2026-12-07:d1", since: START },
    ]);
    expect(kinds(waiting(), at(60))).toEqual([]);
  });

  it("SIG-07: the same key while a notice is due, in any time zone", () => {
    const ny = waiting({ days: [makeDay("2026-12-07", NY)] }); // 20:00 = 01:00Z the next day
    const [first] = notices(ny, "2026-12-08T01:01:00.000Z");
    expect(first).toEqual({
      kind: "window_start",
      key: "window_start:2026-12-07:d1",
      start: "20:00",
    });
    expect(notices(ny, "2026-12-08T01:09:00.000Z")).toEqual([first]);
  });

  it("SIG-07: nothing to start: a session runs, no work is left, an emergency", () => {
    expect(kinds(snapshot(), at(1))).toEqual([]);
    // The clock of the browser is behind by as long as the answer took.
    expect(kinds(snapshot({ sessions: [session({ startedAt: at(2) })] }), at(1))).toEqual([]);
    expect(kinds(waiting({ sessions: [session({ endedAt: at(5) })] }), at(6))).toEqual([]);
    expect(kinds(waiting({ tasks: [] }), at(1))).toEqual([]);
    for (const min of [1, 14]) expect(kinds(waiting({ unlocks: [unlock] }), at(min))).toEqual([]);
  });

  it("SIG-07, SESS-10: idle since the last session", () => {
    const s = waiting({ sessions: [session({ endedAt: at(20) })] });
    expect(kinds(s, at(34))).toEqual([]);
    expect(notices(s, at(35))).toEqual([
      { kind: "idle", key: `idle:2026-12-07:d1:${at(20)}`, since: at(20) },
    ]);
  });

  it("SIG-07, SIG-08: a voided session, for half an hour", () => {
    const s = snapshot({
      tasks: [makeTask({ id: "t" })],
      sessions: [session({ startedAt: at(-60), endedAt: at(-40), violationCount: 3 })],
    });
    expect(notices(s, at(-39))).toEqual([{ kind: "session_voided", key: "session_voided:s" }]);
    expect(kinds(s, at(-10))).toEqual([]);
    const two = { ...s, sessions: s.sessions.map((x) => ({ ...x, violationCount: 2 })) };
    expect(kinds(two, at(-39))).toEqual([]);
  });

  it("SIG-08: a session that this browser still saw open is told as voided, however late", () => {
    const open = snapshot();
    const over = (o: Partial<Session>) =>
      snapshot({ sessions: [session({ endedAt: at(10), violationCount: 3, ...o })] });
    expect(voidedSince(open, over({}))).toEqual([
      { kind: "session_voided", key: "session_voided:s" },
    ]);
    expect(voidedSince(open, over({ violationCount: 2 }))).toEqual([]);
    expect(voidedSince(open, over({ id: "other" }))).toEqual([]);
    expect(voidedSince(open, open)).toEqual([]);
    expect(voidedSince(over({}), over({}))).toEqual([]);
    expect(voidedSince(null, over({}))).toEqual([]);
    expect(voidedSince(open, null)).toEqual([]);
    expect(voidedSince(open, { ...over({}), contractStatus: "terminated" })).toEqual([]);
  });

  it("SIG-07, SIG-08: a verdict, with what is left", () => {
    const won = passed(at(-20), at(-10), { id: "a" });
    const failed = makeTask({
      id: "b",
      status: "active",
      attempts: 1,
      submissions: [
        { attemptNo: 1, submittedAt: at(-20), verdict: "fail", verdictAt: at(-5), verifier: null },
      ],
    });
    const s = snapshot({
      sessions: [],
      tasks: [
        won,
        failed,
        makeTask({ id: "c", isDebt: true, date: "2026-12-05" }),
        makeTask({ id: "tomorrow", date: "2026-12-08" }),
      ],
    });
    expect(notices(s, at(-1))).toEqual([
      { kind: "verdict", key: "verdict:a:1:pass", verdict: "pass", left: 2 },
      { kind: "verdict", key: "verdict:b:1:fail", verdict: "fail", left: 1 },
    ] satisfies Notice[]);
    expect(notices(s, at(22)).filter((n) => n.kind === "verdict")).toMatchObject([
      { verdict: "fail" },
    ]);
  });

  it("SIG-07, SIG-08: the end of a day, for 12 hours, if there was something to do", () => {
    const settled = { date: "2026-12-06", at: "2026-12-06T17:05:00.000Z", quota: 2 };
    const missed = makeTask({ id: "m", isDebt: true, debtSince: "2026-12-06" });
    const old = makeTask({ id: "o", isDebt: true, debtSince: "2026-12-05" });
    const s = snapshot({ settled, sessions: [], tasks: [missed, old] });
    expect(notices(s, addHours(settled.at, 8))).toEqual([
      { kind: "day_settled", key: "day_settled:2026-12-06", missed: 1, debts: 2 },
    ]);
    expect(kinds(s, addHours(settled.at, 12))).toEqual([]);
    const rest = { ...s, settled: { ...settled, quota: 0 } };
    expect(kinds(rest, addHours(settled.at, 8))).toEqual([]);
  });

  it("SIG-08: bankruptcy instead of the end of the day", () => {
    const settled = { date: "2026-12-06", at: "2026-12-06T17:05:00.000Z", quota: 2 };
    const lockdown = {
      kind: "bankrupt" as const,
      startsAt: settled.at,
      endsAt: addHours(settled.at, 48),
    };
    const s = snapshot({ settled, sessions: [], tasks: [], lockdowns: [lockdown] });
    expect(notices(s, addHours(settled.at, 1))).toEqual([
      { kind: "bankrupt", key: `bankrupt:${settled.at}`, endsAt: lockdown.endsAt },
    ]);
    expect(kinds(s, addHours(settled.at, 12))).toEqual([]);
    const chosen = { ...lockdown, kind: "voluntary" as const };
    expect(kinds({ ...s, lockdowns: [chosen] }, addHours(settled.at, 1))).toEqual(["day_settled"]);
  });

  it("EXIT-04: nothing without an active contract", () => {
    const over = { contractStatus: "abandoned" as const };
    expect(notices(waiting(over), at(1))).toEqual([]);
    expect(notices(waiting(over), at(31))).toEqual([]);
  });
});
