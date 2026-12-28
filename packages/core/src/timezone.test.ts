import { describe, expect, it } from "vitest";
import { dayAt, dayFor } from "./days";
import { computeEnforcement } from "./enforcement";
import { buildDaySnapshot, type RolloverInput, rolloverStep, startContract } from "./plan";
import { settleDay } from "./settle";
import { BASE_TERMS, DAILY_SCHEDULE, makeDay, makeSettleState, makeTask, passed } from "./testing";
import { checkTimezoneMismatch, requestTimezoneChange, timezoneAt } from "./timezone";
import type { ContractChange, ContractTerms, RestDay, TimezoneChange } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const TOKYO = "Asia/Tokyo";
const LONDON = "Europe/London";
const MON_15 = "2026-12-07T08:00:00.000Z";
const T = "2026-12-07T17:00:00.000Z"; // T(2026-12-07) in Vietnam

const today = makeDay("2026-12-07", VN);
const change = (fromTz: string, toTz: string, effectiveAt: string): TimezoneChange => ({
  fromTz,
  toTz,
  requestedAt: effectiveAt,
  effectiveAt,
});

it("TZ-08: only names that the profile takes", () => {
  for (const name of ["+14:00", "asia/tokyo", "Mars/Base"])
    expect(requestTimezoneChange({ baseTz: VN, changes: [], today }, name, MON_15)).toEqual({
      ok: false,
      code: "INVALID_TIMEZONE",
    });
});

function rollover(
  over: {
    terms?: ContractTerms;
    changes?: ContractChange[];
    tzChanges?: TimezoneChange[];
    restDays?: RestDay[];
    day?: ReturnType<typeof makeDay>;
  } = {},
): RolloverInput {
  const day = over.day ?? today;
  return {
    userId: "user-1",
    settle: {
      ...makeSettleState(day, [
        passed("2026-12-07T13:10:00.000Z", "2026-12-07T13:10:00.000Z", { date: day.date }),
      ]),
      unlocks: [],
      appeals: [],
    },
    next: null,
    terms: { base: over.terms ?? BASE_TERMS, changes: over.changes ?? [] },
    timezone: { base: day.tz, changes: over.tzChanges ?? [] },
    restDays: over.restDays ?? [],
  };
}

const withTuesday = (start: string, end: string): ContractTerms => ({
  ...BASE_TERMS,
  schedule: [
    ...DAILY_SCHEDULE,
    { id: "early", weekday: 2, start, end } as ContractTerms["schedule"][number],
  ],
});

describe("timezone changes", () => {
  it("TZ-01: a change requested at 15:00 takes effect at T(D); D still settles in the old zone", () => {
    const r = requestTimezoneChange({ baseTz: VN, changes: [], today }, TOKYO, MON_15);
    expect(r).toEqual({
      ok: true,
      value: {
        state: [{ fromTz: VN, toTz: TOKYO, requestedAt: MON_15, effectiveAt: T }],
        events: [{ type: "TZ_CHANGE_SCHEDULED", toTz: TOKYO, effectiveAt: T }],
      },
    });
    if (!r.ok) return;
    expect(timezoneAt(VN, r.value.state, "2026-12-07T16:59:59.000Z")).toBe(VN);
    expect(timezoneAt(VN, r.value.state, T)).toBe(TOKYO);
    const step = rolloverStep(rollover({ tzChanges: r.value.state }), T);
    expect(step.state.settle.day).toMatchObject({ tz: VN, endsAt: T, settledAt: T });
    expect(step.state.next?.tz).toBe(TOKYO);
  });

  it("TZ-02: a third change in the same local month is rejected", () => {
    const changes = [
      change(VN, TOKYO, "2026-12-01T17:00:00.000Z"),
      change(TOKYO, VN, "2026-12-03T15:00:00.000Z"),
    ];
    expect(requestTimezoneChange({ baseTz: VN, changes, today }, LONDON, MON_15)).toEqual({
      ok: false,
      code: "TZ_LIMIT",
    });
    const november = [change(VN, TOKYO, "2026-11-20T17:00:00.000Z"), changes[1] as TimezoneChange];
    expect(requestTimezoneChange({ baseTz: VN, changes: november, today }, LONDON, MON_15).ok).toBe(
      true,
    );
  });

  it("rejects an unknown zone, the current zone and a second pending change", () => {
    const ask = (changes: TimezoneChange[], toTz: string) =>
      requestTimezoneChange({ baseTz: VN, changes, today }, toTz, MON_15);
    expect(ask([], "Mars/Olympus")).toEqual({ ok: false, code: "INVALID_TIMEZONE" });
    expect(ask([], VN)).toEqual({ ok: false, code: "SAME_TIMEZONE" });
    expect(ask([change(VN, TOKYO, T)], LONDON)).toEqual({ ok: false, code: "CHANGE_PENDING" });
  });

  it("TZ-03: a device zone different from the profile asks the user instead of changing", () => {
    const winter = "2026-12-07T08:00:00.000Z";
    const check = (profile: string, device: string) =>
      checkTimezoneMismatch(profile, device, winter);
    expect(check(VN, TOKYO)).toEqual([{ type: "TZ_MISMATCH", profileTz: VN, deviceTz: TOKYO }]);
    expect(check(VN, VN)).toEqual([]);
    // Chrome still uses the old name.
    expect(check(VN, "Asia/Saigon")).toEqual([]);
    // The same time now, but not in summer.
    expect(check("Europe/London", "Africa/Abidjan")).toHaveLength(1);
    expect(check(NY, "America/Detroit")).toEqual([]);
    // Nothing to offer the user.
    expect(check(VN, "Not/AZone")).toEqual([]);
  });

  it("TZ-04: New York DST days are 23 and 25 hours long; quota stays nominal", () => {
    const spring = buildDaySnapshot({
      date: "2026-03-08",
      tz: NY,
      schedule: DAILY_SCHEDULE,
      tasksPerHour: 2,
      restDay: false,
    });
    expect([spring.startsAt, spring.endsAt]).toEqual([
      "2026-03-08T05:00:00.000Z",
      "2026-03-09T04:00:00.000Z",
    ]);
    expect(spring.windows[0]).toMatchObject({ startsAt: "2026-03-09T00:00:00.000Z", tasks: 2 });
    const fall = makeDay("2026-11-01", NY);
    expect([fall.startsAt, fall.endsAt]).toEqual([
      "2026-11-01T04:00:00.000Z",
      "2026-11-02T05:00:00.000Z",
    ]);
    expect(fall.quota).toBe(2);
  });

  it("TZ-05: moving east to Tokyo starts 2026-12-08 at T and drops the 01:00 window", () => {
    const step = rolloverStep(
      rollover({ terms: withTuesday("01:00", "02:00"), tzChanges: [change(VN, TOKYO, T)] }),
      T,
    );
    expect(step.state.next).toMatchObject({
      date: "2026-12-08",
      tz: TOKYO,
      startsAt: T,
      endsAt: "2026-12-08T15:00:00.000Z",
      quota: 2,
    });
    expect(step.state.next?.windows.map((w) => w.id)).toEqual(["d2"]);
  });

  it("TZ-06: moving west to London leaves a 7-hour gap that belongs to no day", () => {
    const step = rolloverStep(rollover({ tzChanges: [change(VN, LONDON, T)] }), T);
    const next = step.state.next;
    expect(next).toMatchObject({
      tz: LONDON,
      startsAt: "2026-12-08T00:00:00.000Z",
      endsAt: "2026-12-09T00:00:00.000Z",
    });
    if (next === null) return;
    const gap = "2026-12-07T20:00:00.000Z";
    expect(dayAt(gap, [today, next])).toBeNull();
    expect(dayFor(gap, [today, next])?.date).toBe("2026-12-08");
    const enforcement = (tasks = [makeTask({ isDebt: true, debtSince: "2026-12-06" })]) =>
      computeEnforcement(
        {
          today: dayAt(gap, [today, next]),
          tasks,
          lockdowns: [],
          unlocks: [],
          budgetUsedMin: 0,
          budgetMin: 60,
          contractStatus: "active",
        },
        gap,
      );
    expect(enforcement()).toBe("DEBT_LOCK");
    expect(enforcement([])).toBe("FREE");
  });

  it("TZ-07: a window crossing the new day start is dropped, not shortened", () => {
    const step = rolloverStep(
      rollover({ terms: withTuesday("01:30", "02:30"), tzChanges: [change(VN, TOKYO, T)] }),
      T,
    );
    expect(step.state.next?.windows.map((w) => w.id)).toEqual(["d2"]);
  });

  it("TZ-05: a jump so far east that the first day has no length gives a zero-quota day", () => {
    const honolulu = makeDay("2026-12-07", "Pacific/Honolulu");
    const t = honolulu.endsAt; // 2026-12-08T10:00Z = 00:00 on 2026-12-09 in Kiritimati
    const step = rolloverStep(
      rollover({ day: honolulu, tzChanges: [change("Pacific/Honolulu", "Pacific/Kiritimati", t)] }),
      t,
    );
    const next = step.state.next;
    expect(next).toMatchObject({
      date: "2026-12-08",
      startsAt: t,
      endsAt: t,
      quota: 0,
      windows: [],
    });
    if (next === null) return;
    const settled = settleDay({ ...makeSettleState(next, []), unlocks: [], appeals: [] }, t);
    expect(settled.ok && settled.value.state.day.quotaMet).toBe(true);
  });
});

describe("rollover from contract data", () => {
  it("PLAN-02: the next day uses changes in force at planning time only", () => {
    const changes: ContractChange[] = [
      {
        group: "schedule",
        kind: "tighten",
        ops: [{ op: "set", field: "tasksPerHour", value: 3 }],
        requestedAt: MON_15,
        effectiveAt: T,
        appliedAt: null,
        cancelledAt: null,
      },
      {
        group: "schedule",
        kind: "relax",
        ops: [{ op: "removeWindow", windowId: "d2" }],
        requestedAt: MON_15,
        effectiveAt: "2026-12-10T17:00:00.000Z",
        appliedAt: null,
        cancelledAt: null,
      },
    ];
    const step = rolloverStep(rollover({ changes }), T);
    expect(step.state.next).toMatchObject({ quota: 3, quotaRef: 3 });
    expect(step.state.next?.windows.map((w) => w.id)).toEqual(["d2"]);
  });

  it("PLAN-05: an approved rest day gives quota 0 and no windows", () => {
    const restDays: RestDay[] = [
      {
        date: "2026-12-08",
        kind: "planned",
        status: "approved",
        requestedAt: "2026-12-01T00:00:00.000Z",
      },
    ];
    expect(rolloverStep(rollover({ restDays }), T).state.next).toMatchObject({
      quota: 0,
      windows: [],
    });
  });

  it("PLAN-01: signing a contract creates the next day's snapshot and plans it right away", () => {
    const day = startContract(
      {
        userId: "user-1",
        terms: { base: BASE_TERMS, changes: [] },
        timezone: { base: VN, changes: [] },
        restDays: [],
      },
      MON_15,
    );
    expect(day).toMatchObject({
      date: "2026-12-08",
      tz: VN,
      startsAt: T,
      planAfter: MON_15,
      plannedAt: null,
      quota: 2,
    });
  });
});
