import { describe, expect, it } from "vitest";
import { computeEnforcement } from "./enforcement";
import {
  canSend,
  checkAbandonment,
  type ExitState,
  enqueueNotification,
  exitViaUninstall,
  heartbeatGap,
  isConfirmPhrase,
  terminateContract,
} from "./exit";
import { buildDaySnapshot } from "./plan";
import { makeDay, makeTask } from "./testing";
import { addHours, addMinutes } from "./time";
import type { ContractLife, DaySnapshot, Notification } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const SIGNED = "2026-11-20T00:00:00.000Z";
const active: ContractLife = { status: "active", signedAt: SIGNED, lastWarningSentAt: null };
const exitState = (contract: ContractLife = active): ExitState => ({ contract, discipline: [] });

// Monday 2026-12-07, window 20:00–22:00 in Vietnam = 13:00Z–15:00Z.
const longDay = buildDaySnapshot({
  date: "2026-12-07",
  tz: VN,
  schedule: [{ id: "w", weekday: 1, start: "20:00", end: "22:00" }],
  tasksPerHour: 2,
  restDay: false,
});
const at = (m: number) => addMinutes("2026-12-07T13:00:00.000Z", m); // minutes after 20:00
const gap = (last: string | null, now: string, days: DaySnapshot[] = [longDay]) =>
  heartbeatGap({ lastHeartbeatAt: last, days }, now);
const violation = (last: string) => ({
  type: "VIOLATION",
  kind: "heartbeat_gap",
  key: last,
  gapStartedAt: last,
});

describe("heartbeat", () => {
  it("HB-01: 15 minutes without heartbeat inside a window is one heartbeat_gap", () => {
    expect(gap(at(10), at(24))).toEqual([]);
    expect(gap(at(10), at(30))).toEqual([violation(at(10))]);
    expect(gap(null, at(30))).toEqual([]);
  });

  it("HB-01: only the part of the gap inside a window counts", () => {
    expect(gap(at(-60), at(10))).toEqual([]); // 19:00 → 20:10: 10 minutes inside the window
    expect(gap(at(-60), at(15))).toEqual([violation(at(-60))]);
  });

  it("HB-05: a gap is recorded when the heartbeat arrives; the watchdog adds nothing", () => {
    expect(gap(at(10), at(40))).toEqual([violation(at(10))]); // heartbeat 20:10 then 20:40
    expect(gap(at(55), at(60))).toEqual([]); // watchdog 21:00 after heartbeats every 5 minutes
    expect(gap(at(10), at(30))).toEqual(gap(at(10), at(40))); // watchdog 20:30 and arrival share the key
  });
});

const days = (dates: string[], tz = VN, rest: string[] = []): DaySnapshot[] =>
  dates.map((d) => (rest.includes(d) ? makeDay(d, tz, { windows: [], quota: 0 }) : makeDay(d, tz)));
const LAST = "2026-12-07T10:00:00.000Z"; // before the 20:00 windows (13:00Z)
const week = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"];

describe("abandonment", () => {
  it("HB-02: 72 hours without heartbeat and 2 missed windows abandons with one last warning", () => {
    const now = addHours(LAST, 72);
    expect(
      checkAbandonment(
        exitState(),
        { lastHeartbeatAt: LAST, days: days(week) },
        addMinutes(now, -1),
      ).events,
    ).toEqual([]);
    const out = checkAbandonment(exitState(), { lastHeartbeatAt: LAST, days: days(week) }, now);
    expect(out.state.contract).toEqual({ ...active, status: "abandoned", lastWarningSentAt: now });
    expect(out.state.discipline).toEqual([{ kind: "abandoned", at: now }]);
    expect(out.events).toEqual([
      { type: "CONTRACT_ABANDONED" },
      { type: "LAST_WARNING", channel: "email" },
    ]);
    expect(
      checkAbandonment(out.state, { lastHeartbeatAt: LAST, days: days(week) }, addHours(now, 1))
        .events,
    ).toEqual([]);
  });

  it("HB-02: New York, 72 real hours across the DST end", () => {
    const last = "2026-10-30T00:00:00.000Z";
    const ny = days(["2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"], NY);
    const out = checkAbandonment(
      exitState(),
      { lastHeartbeatAt: last, days: ny },
      "2026-11-02T00:00:00.000Z",
    );
    expect(out.state.contract.status).toBe("abandoned");
  });

  it("HB-02: with no heartbeat ever, the gap counts from signing", () => {
    const signed: ContractLife = { ...active, signedAt: LAST };
    const out = checkAbandonment(
      exitState(signed),
      { lastHeartbeatAt: null, days: days(week) },
      addHours(LAST, 72),
    );
    expect(out.state.contract.status).toBe("abandoned");
  });

  it("HB-03: 80 hours but only one missed window is not abandonment", () => {
    const rest = ["2026-12-08", "2026-12-09", "2026-12-10"];
    const out = checkAbandonment(
      exitState(),
      { lastHeartbeatAt: LAST, days: days(week, VN, rest) },
      addHours(LAST, 80),
    );
    expect(out.events).toEqual([]);
  });

  it("HB-04: missed windows on approved rest days do not count", () => {
    const out = checkAbandonment(
      exitState(),
      { lastHeartbeatAt: LAST, days: days(week, VN, week) },
      addHours(LAST, 90),
    );
    expect(out).toEqual({ state: exitState(), events: [] });
  });
});

describe("exit", () => {
  const NOW = "2026-12-07T08:00:00.000Z";
  /** The only browser of the user. */
  const alone = { tokenValid: true, otherSeenAt: null };

  it("EXIT-01: ending in the app terminates, records the warning and frees the browser", () => {
    const out = terminateContract(exitState(), NOW);
    expect(out).toEqual({
      ok: true,
      value: {
        state: {
          contract: { ...active, status: "terminated", lastWarningSentAt: NOW },
          discipline: [],
        },
        events: [{ type: "CONTRACT_TERMINATED" }],
      },
    });
    const status = computeEnforcement(
      {
        today: makeDay("2026-12-07", VN),
        tasks: [makeTask({ isDebt: true, debtSince: "2026-12-06" })],
        lockdowns: [{ kind: "bankrupt", startsAt: addHours(NOW, -1), endsAt: addHours(NOW, 47) }],
        unlocks: [],
        budgetUsedMin: 0,
        budgetMin: 60,
        contractStatus: "terminated",
      },
      NOW,
    );
    expect(status).toBe("FREE");
    expect(terminateContract(out.ok ? out.value.state : exitState(), NOW)).toEqual({
      ok: false,
      code: "NOT_ACTIVE",
    });
  });

  it("OUT-02: the phrase, whatever its capitals and spaces, and nothing close to it", () => {
    const is = (typed: string) => isConfirmPhrase(typed, ["kết thúc", "end contract"]);
    expect(
      ["kết thúc", " Kết  Thúc ", "kết thúc".normalize("NFD"), "End contract"].map(is),
    ).toEqual([true, true, true, true]);
    expect(["", "ket thuc", "kết thúc hợp đồng", "end"].map(is)).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("EXIT-02: opening /exit with a valid token abandons; the page is the last warning", () => {
    const out = exitViaUninstall(exitState(), alone, NOW);
    expect(out.state.contract).toEqual({ ...active, status: "abandoned", lastWarningSentAt: NOW });
    expect(out.state.discipline).toEqual([{ kind: "abandoned", at: NOW }]);
    expect(out.events).toEqual([
      { type: "CONTRACT_ABANDONED" },
      { type: "LAST_WARNING", channel: "page" },
    ]);
  });

  it("EXIT-02: another browser that reported within 72 hours keeps the contract", () => {
    const seen = (otherSeenAt: string) =>
      exitViaUninstall(exitState(), { tokenValid: true, otherSeenAt }, NOW);
    expect(seen(addHours(NOW, -1))).toEqual({ state: exitState(), events: [] });
    expect(seen(addMinutes(addHours(NOW, -72), 1)).events).toEqual([]);
    expect(seen(addHours(NOW, -72)).state.contract.status).toBe("abandoned");
  });

  it("EXIT-03: once a last warning was sent no channel sends another", () => {
    const warned: ContractLife = { ...active, lastWarningSentAt: "2026-12-01T00:00:00.000Z" };
    expect(
      checkAbandonment(
        exitState(warned),
        { lastHeartbeatAt: LAST, days: days(week) },
        addHours(LAST, 100),
      ).events,
    ).toEqual([]);
    const out = exitViaUninstall(exitState(warned), alone, NOW);
    expect(out.events).toEqual([{ type: "CONTRACT_ABANDONED" }]);
    expect(out.state.contract.lastWarningSentAt).toBe("2026-12-01T00:00:00.000Z");
    const ended = terminateContract(exitState(warned), NOW);
    expect(ended.ok && ended.value.state.contract.lastWarningSentAt).toBe(
      "2026-12-01T00:00:00.000Z",
    );
  });

  it("EXIT-04: after the contract stops being active only LAST_WARNING may be sent", () => {
    const abandoned: ContractLife = { ...active, status: "abandoned", lastWarningSentAt: NOW };
    expect(canSend(abandoned, "WEEKLY_REPORT")).toBe(false);
    expect(canSend(abandoned, "REMIND_START")).toBe(false);
    expect(canSend(abandoned, "LAST_WARNING")).toBe(true);
    expect(canSend(active, "REMIND_START")).toBe(true);
    expect(enqueueNotification(abandoned, [], { kind: "REMIND_START", key: "k" }, NOW)).toEqual([]);
  });

  it("EXIT-05: a wrong or used token does nothing", () => {
    expect(exitViaUninstall(exitState(), { ...alone, tokenValid: false }, NOW)).toEqual({
      state: exitState(),
      events: [],
    });
    const terminated = exitState({ ...active, status: "terminated", lastWarningSentAt: NOW });
    expect(exitViaUninstall(terminated, alone, NOW)).toEqual({ state: terminated, events: [] });
  });

  it("EXIT-06: a retried LAST_WARNING is not queued twice; keyed signals are deduped", () => {
    const abandoned: ContractLife = { ...active, status: "abandoned", lastWarningSentAt: NOW };
    const once = enqueueNotification(abandoned, [], { kind: "LAST_WARNING", key: null }, NOW);
    expect(once).toEqual([{ kind: "LAST_WARNING", key: null, createdAt: NOW }]);
    expect(
      enqueueNotification(abandoned, once, { kind: "LAST_WARNING", key: null }, addMinutes(NOW, 1)),
    ).toBe(once);
    const outbox: Notification[] = enqueueNotification(
      active,
      [],
      { kind: "REMIND_START", key: "d1" },
      NOW,
    );
    expect(enqueueNotification(active, outbox, { kind: "REMIND_START", key: "d1" }, NOW)).toBe(
      outbox,
    );
    expect(
      enqueueNotification(active, outbox, { kind: "REMIND_START", key: "d2" }, NOW),
    ).toHaveLength(2);
  });
});
