import { describe, expect, it } from "vitest";
import type { ContractSetup } from "./plan";
import { type EnforcementSnapshot, enforceAt, leisureTab, snapshotDays } from "./snapshot";
import { BASE_TERMS, makeDay, makeTask, passed } from "./testing";
import type { DayPlanState, Session, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const today = makeDay("2026-12-07", VN); // window 20:00–21:00 = 13:00Z–14:00Z, quota 2
const inWindow = "2026-12-07T13:30:00.000Z";
const outside = "2026-12-07T10:00:00.000Z";
const APP = ["app.test"];

const snapshot = (over: Partial<EnforcementSnapshot> = {}): EnforcementSnapshot => ({
  contractStatus: "active",
  days: [today],
  tasks: [],
  sessions: [],
  lockdowns: [],
  unlocks: [],
  usage: [],
  budgetMin: 60,
  settled: null,
  lists: { blockMode: "blacklist", blacklist: ["youtube.com"], whitelist: [] },
  ...over,
});
const done = [
  passed("2026-12-07T13:05:00.000Z", "2026-12-07T13:06:00.000Z"),
  passed("2026-12-07T13:10:00.000Z", "2026-12-07T13:11:00.000Z"),
];
const debt: Task = makeTask({ id: "d", isDebt: true, debtSince: "2026-12-06" });

describe("enforceAt", () => {
  it("EXT-04: status, policy, day and end of the lock from one snapshot", () => {
    expect(enforceAt(snapshot(), APP, inWindow)).toEqual({
      status: "WINDOW_LOCK",
      policy: { kind: "blacklist", block: ["youtube.com"], allow: APP },
      date: "2026-12-07",
      endsAt: "2026-12-07T14:00:00.000Z",
      usedMin: 0,
    });
    expect(enforceAt(snapshot(), APP, outside)).toMatchObject({
      status: "FREE",
      policy: { kind: "none" },
      endsAt: null,
    });
  });

  it("EXT-03: a contract that ended blocks nothing", () => {
    const s = snapshot({ contractStatus: "terminated", tasks: [debt] });
    expect(enforceAt(s, APP, inWindow).policy).toEqual({ kind: "none" });
  });

  it("EXT-04: past the last known day there is no window, but debt still locks", () => {
    const later = "2026-12-20T13:30:00.000Z";
    expect(enforceAt(snapshot(), APP, later)).toMatchObject({ status: "FREE", date: null });
    expect(enforceAt(snapshot({ tasks: [debt] }), APP, later).status).toBe("DEBT_LOCK");
  });

  it("ENF-12: the minutes of the day decide between BUDGET and WINDOW_LOCK", () => {
    const used = (date: string, usedMin: number) =>
      enforceAt(snapshot({ tasks: done, usage: [{ date, usedMin }] }), APP, inWindow);
    expect(used("2026-12-07", 59)).toMatchObject({ status: "BUDGET", usedMin: 59 });
    expect(used("2026-12-07", 60).status).toBe("WINDOW_LOCK");
    expect(used("2026-12-06", 60)).toMatchObject({ status: "BUDGET", usedMin: 0 });
  });

  it("ENF-16: the open session opens the domains of its task until it lapses", () => {
    const task = makeTask({
      id: "t",
      status: "active",
      timeboxMin: 10,
      allowedDomains: ["youtube.com"],
    });
    const session: Session = {
      taskId: "t",
      startedAt: "2026-12-07T13:15:00.000Z",
      endedAt: null,
      violationCount: 0,
      overtimeAt: null,
    };
    const s = snapshot({ tasks: [task], sessions: [session] });
    const allowed = (now: string) => {
      const { policy } = enforceAt(s, APP, now);
      return policy.kind === "none" ? null : policy.allow;
    };
    expect(allowed("2026-12-07T13:34:59.000Z")).toEqual(["app.test", "youtube.com"]);
    expect(allowed("2026-12-07T13:35:00.000Z")).toEqual(["app.test"]);
  });

  it("EXT-09: says when the lock ends: the last of adjoining windows, the lockdown, the unlock", () => {
    const [w] = today.windows;
    if (w === undefined) throw new Error("no window");
    const next = { ...w, id: "w2", startsAt: w.endsAt, endsAt: "2026-12-07T15:00:00.000Z" };
    const end = (over: Partial<EnforcementSnapshot>, now = inWindow) =>
      enforceAt(snapshot(over), APP, now).endsAt;
    expect(end({ days: [{ ...today, windows: [w, next] }] })).toBe("2026-12-07T15:00:00.000Z");
    // The debt keeps it locked after the window.
    expect(end({ tasks: [debt] })).toBeNull();
    const lockdown = { startsAt: outside, endsAt: "2026-12-07T18:00:00.000Z" };
    expect(end({ lockdowns: [{ kind: "voluntary", ...lockdown }] })).toBe(lockdown.endsAt);
    const unlock = {
      status: "granted" as const,
      requestedAt: "2026-12-07T12:50:00.000Z",
      eligibleAt: "2026-12-07T13:20:00.000Z",
      grantedAt: "2026-12-07T13:25:00.000Z",
      expiresAt: "2026-12-07T13:40:00.000Z",
    };
    expect(end({ unlocks: [unlock] })).toBe(unlock.expiresAt);
    expect(end({ tasks: [debt] }, outside)).toBeNull();
  });
});

describe("snapshotDays", () => {
  const setup = (tz: string): ContractSetup => ({
    userId: "u",
    terms: { base: BASE_TERMS, changes: [] },
    timezone: { base: tz, changes: [] },
    restDays: [],
  });
  const dates = (days: { date: string }[]) => days.map((d) => d.date);

  it("EXT-04: the open day and those of the next 48 hours, not the settled ones", () => {
    const settled = makeDay("2026-12-06", VN, { settledAt: today.startsAt });
    const days = snapshotDays(setup(VN), [settled, today], inWindow);
    expect(dates(days)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"]);
    expect(days[1]).toMatchObject({ quota: 2, startsAt: today.endsAt });
    // The night the clocks go back in New York the day has 25 hours.
    const change = makeDay("2026-10-31", NY);
    const autumn = snapshotDays(setup(NY), [change], "2026-10-31T13:00:00.000Z");
    expect(dates(autumn)).toEqual(["2026-10-31", "2026-11-01", "2026-11-02"]);
    expect(autumn[2]?.startsAt).toBe("2026-11-02T05:00:00.000Z");
  });

  it("EXT-05: a window that got no orders because the plan is late does not lock", () => {
    const unplanned = { ...today, plannedAt: null };
    const locked = (day: DayPlanState, now: string) =>
      enforceAt(snapshot({ days: snapshotDays(setup(VN), [day], now) }), APP, now).status;
    expect(locked(unplanned, "2026-12-07T13:15:00.000Z")).toBe("WINDOW_LOCK");
    expect(locked(unplanned, "2026-12-07T13:15:01.000Z")).toBe("FREE");
    expect(locked(today, "2026-12-07T13:15:01.000Z")).toBe("WINDOW_LOCK");
  });

  it("EXT-05: only the late window is left out, not the later one of that day", () => {
    const [first] = today.windows;
    if (first === undefined) throw new Error("no window");
    const later = {
      ...first,
      id: "later",
      startsAt: "2026-12-07T15:00:00.000Z",
      endsAt: "2026-12-07T16:00:00.000Z",
    };
    const day = { ...today, plannedAt: null, windows: [first, later] };
    const days = snapshotDays(setup(VN), [day], "2026-12-07T13:20:00.000Z");
    const status = (now: string) => enforceAt(snapshot({ days }), APP, now).status;
    expect(status("2026-12-07T13:20:00.000Z")).toBe("FREE");
    expect(status("2026-12-07T15:00:00.000Z")).toBe("WINDOW_LOCK");
  });

  it("EXT-05: nor does a day lock that has no row because the day before was not settled", () => {
    const tomorrow = "2026-12-08T13:30:00.000Z";
    const at = (now: string) => snapshotDays(setup(VN), [today], now);
    const status = (now: string) => enforceAt(snapshot({ days: at(now) }), APP, now).status;
    expect(status(tomorrow)).toBe("FREE");
    // Not late yet: the plan may still come.
    expect(status("2026-12-08T13:10:00.000Z")).toBe("WINDOW_LOCK");
  });

  it("EXT-05: an old snapshot stays strict: only the server drops a late window", () => {
    const days = snapshotDays(setup(VN), [{ ...today, plannedAt: null }], outside);
    expect(enforceAt(snapshot({ days }), APP, inWindow).status).toBe("WINDOW_LOCK");
  });
});

describe("leisureTab", () => {
  const tab = (host: string, over: object = {}) => ({
    host,
    watching: false,
    audible: false,
    ...over,
  });
  const counts = (...tabs: ReturnType<typeof tab>[]) => leisureTab(tabs, snapshot().lists, APP);

  it("EXT-06: a listed site that is looked at or heard", () => {
    expect(counts(tab("www.youtube.com", { watching: true }))).toBe(true);
    expect(counts(tab("music.youtube.com", { audible: true }))).toBe(true);
    expect(counts(tab("youtube.com"))).toBe(false);
    expect(counts(tab("example.com", { watching: true, audible: true }))).toBe(false);
    expect(counts()).toBe(false);
  });

  it("EXT-06: what is always open does not count", () => {
    const lists = { ...snapshot().lists, blacklist: ["github.com"] };
    expect(leisureTab([tab("github.com", { watching: true })], lists, ["github.com"])).toBe(false);
  });
});
