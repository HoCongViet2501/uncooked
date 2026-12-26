import { describe, expect, it } from "vitest";
import { computeEnforcement } from "./enforcement";
import { cancelRestDay, isRestDay, requestRestDay, requestSickDay } from "./rest";
import { makeDay, makeTask, passed, submitted } from "./testing";
import type { DisciplineRecord, RestDay } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const MON_19 = "2026-12-07T12:00:00.000Z"; // Monday 19:00 in Vietnam

const approved = (date: string, kind: RestDay["kind"] = "planned", id = `r-${date}`): RestDay => ({
  id,
  date,
  kind,
  status: "approved",
  requestedAt: "2026-11-01T00:00:00.000Z",
});
const ask = (date: string, now: string, restDays: RestDay[] = [], tz = VN) =>
  requestRestDay({ restDays, tz }, date, now);

describe("rest days", () => {
  it("REST-01: Monday 19:00 asking for Thursday (53 hours ahead) is approved", () => {
    const r = ask("2026-12-10", MON_19);
    expect(r).toEqual({
      ok: true,
      value: {
        state: [{ date: "2026-12-10", kind: "planned", status: "approved", requestedAt: MON_19 }],
        events: [{ type: "REST_DAY_APPROVED", date: "2026-12-10", kind: "planned" }],
      },
    });
  });

  it("REST-02: Monday 19:00 asking for Wednesday (29 hours) is too short", () => {
    expect(ask("2026-12-09", MON_19)).toEqual({ ok: false, code: "NOTICE_TOO_SHORT" });
  });

  it("REST-03: a third rest day in the month is rejected", () => {
    const taken = [approved("2026-12-20"), approved("2026-12-21")];
    expect(ask("2026-12-24", MON_19, taken)).toEqual({ ok: false, code: "MONTHLY_LIMIT" });
    const withCancelled = [
      approved("2026-12-20"),
      { ...approved("2026-12-21"), status: "cancelled" as const },
    ];
    expect(ask("2026-12-24", MON_19, withCancelled).ok).toBe(true);
  });

  it("REST-04: a past day is rejected as retroactive; today is too short", () => {
    expect(ask("2026-12-05", MON_19)).toEqual({ ok: false, code: "RETROACTIVE" });
    expect(ask("2026-12-07", MON_19)).toEqual({ ok: false, code: "NOTICE_TOO_SHORT" });
  });

  it("REST-09: exactly 48 hours of notice is enough", () => {
    expect(ask("2026-12-09", "2026-12-06T17:00:00.000Z").ok).toBe(true); // Monday 00:00 → Wednesday
    expect(ask("2026-12-09", "2026-12-06T17:00:01.000Z")).toEqual({
      ok: false,
      code: "NOTICE_TOO_SHORT",
    });
  });

  it("REST-09: New York notice counts real hours across the DST end", () => {
    // 00:00 EST on 2026-11-03 is 05:00Z; 48 real hours earlier is 2026-11-01T05:00Z.
    expect(ask("2026-11-03", "2026-11-01T05:00:00.000Z", [], NY).ok).toBe(true);
    expect(ask("2026-11-03", "2026-11-01T05:01:00.000Z", [], NY)).toEqual({
      ok: false,
      code: "NOTICE_TOO_SHORT",
    });
  });

  it("REST-10: the limit counts the month of the rest day, not of the request", () => {
    const december = [approved("2026-12-01"), approved("2026-12-02")];
    expect(ask("2026-12-03", "2026-11-30T05:00:00.000Z", december)).toEqual({
      ok: false,
      code: "MONTHLY_LIMIT",
    });
  });

  it("REST-11: at most a year ahead", () => {
    expect(ask("2027-12-07", MON_19).ok).toBe(true);
    expect(ask("2027-12-08", MON_19)).toEqual({ ok: false, code: "TOO_FAR" });
  });

  it("a day that already has an approved rest day cannot be requested again", () => {
    expect(ask("2026-12-10", MON_19, [approved("2026-12-10")])).toEqual({
      ok: false,
      code: "ALREADY_REQUESTED",
    });
  });

  it("REST-08: a future rest day can be cancelled and frees the monthly slot", () => {
    const taken = [approved("2026-12-20", "planned", "a"), approved("2026-12-21", "planned", "b")];
    const r = cancelRestDay({ restDays: taken, tz: VN, days: [] }, "b", MON_19);
    expect(r.ok && r.value.state[1]?.status).toBe("cancelled");
    if (!r.ok) return;
    expect(ask("2026-12-24", MON_19, r.value.state).ok).toBe(true);
    expect(isRestDay(r.value.state, "2026-12-21")).toBe(false);
    expect(isRestDay(r.value.state, "2026-12-20")).toBe(true);
  });

  it("REST-08: not once the day has its plan, even before its midnight (a move west)", () => {
    const restDays = [approved("2026-12-08", "planned", "a")];
    // 20:00 in London on the 7th; the day of Vietnam that ended at 17:00Z has planned the 8th.
    const at = "2026-12-07T20:00:00.000Z";
    const input = { restDays, tz: "Europe/London" };
    expect(cancelRestDay({ ...input, days: [{ date: "2026-12-08" }] }, "a", at)).toEqual({
      ok: false,
      code: "NOT_CANCELLABLE",
    });
    expect(cancelRestDay({ ...input, days: [{ date: "2026-12-07" }] }, "a", at).ok).toBe(true);
  });

  it("REST-08: a started, sick or unknown day cannot be cancelled", () => {
    const days = [approved("2026-12-07", "planned", "a"), approved("2026-12-20", "sick", "b")];
    expect(cancelRestDay({ restDays: days, tz: VN, days: [] }, "a", MON_19)).toEqual({
      ok: false,
      code: "NOT_CANCELLABLE",
    });
    expect(cancelRestDay({ restDays: days, tz: VN, days: [] }, "b", MON_19)).toEqual({
      ok: false,
      code: "NOT_CANCELLABLE",
    });
    expect(cancelRestDay({ restDays: days, tz: VN, days: [] }, "x", MON_19)).toEqual({
      ok: false,
      code: "NOT_FOUND",
    });
  });
});

describe("sick days", () => {
  const today = makeDay("2026-12-07", VN);
  const MON_15 = "2026-12-07T08:00:00.000Z";
  const scheduled = makeTask();
  const active = makeTask({ status: "active" });
  const waiting = submitted("2026-12-07T07:50:00.000Z");
  const done = passed("2026-12-07T07:00:00.000Z", "2026-12-07T07:05:00.000Z");
  const debt = makeTask({ date: "2026-12-05", isDebt: true, debtSince: "2026-12-05" });
  const discipline: DisciplineRecord[] = [];

  it("REST-05: a sick day today cancels today's unfinished regular tasks and zeroes the day", () => {
    const r = requestSickDay(
      {
        restDays: [],
        today,
        tasks: [scheduled, active, waiting, done, debt],
        discipline,
        sessions: [],
      },
      MON_15,
    );
    if (!r.ok) throw new Error(r.code);
    const { tasks, today: day, restDays, discipline: records } = r.value.state;
    expect(tasks.map((t) => [t.status, t.cancelReason])).toEqual([
      ["cancelled", "sick"],
      ["cancelled", "sick"],
      ["cancelled", "sick"],
      ["passed", null],
      ["scheduled", null],
    ]);
    expect(day).toMatchObject({ quota: 0, windows: [] });
    expect(restDays).toEqual([
      { date: "2026-12-07", kind: "sick", status: "approved", requestedAt: MON_15 },
    ]);
    expect(records).toEqual([{ kind: "sick_day", at: MON_15 }]);
    expect(r.value.events).toEqual([
      { type: "REST_DAY_APPROVED", date: "2026-12-07", kind: "sick" },
    ]);
  });

  it("REST-06: a second sick day in the month is rejected", () => {
    const r = requestSickDay(
      { restDays: [approved("2026-12-02", "sick")], today, tasks: [], discipline, sessions: [] },
      MON_15,
    );
    expect(r).toEqual({ ok: false, code: "MONTHLY_LIMIT" });
  });

  it("REST-07: debt stays on a sick or rest day and still locks the blacklist", () => {
    const r = requestSickDay(
      { restDays: [], today, tasks: [debt], discipline, sessions: [] },
      MON_15,
    );
    if (!r.ok) throw new Error(r.code);
    expect(r.value.state.tasks).toEqual([debt]);
    const status = computeEnforcement(
      {
        today: r.value.state.today,
        tasks: [debt],
        lockdowns: [],
        unlocks: [],
        budgetUsedMin: 0,
        budgetMin: 60,
        contractStatus: "active",
      },
      "2026-12-07T13:30:00.000Z",
    );
    expect(status).toBe("DEBT_LOCK");
  });

  it("a sick day on a day that is already a rest day is rejected", () => {
    const r = requestSickDay(
      { restDays: [approved("2026-12-07")], today, tasks: [], discipline, sessions: [] },
      MON_15,
    );
    expect(r).toEqual({ ok: false, code: "ALREADY_REQUESTED" });
  });
});
