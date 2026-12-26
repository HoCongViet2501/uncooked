import { describe, expect, it } from "vitest";
import { type ExitWork, exitFacts } from "./exit-facts";
import { addDays, addHours, addMinutes } from "./time";

const NOW = "2026-12-31T13:00:00.000Z";
const session = (startedAt: string, endedAt: string | null, over: object = {}) => ({
  startedAt,
  endedAt,
  timeboxMin: 30,
  active: false,
  ...over,
});
const work = (over: Partial<ExitWork> = {}): ExitWork => ({
  signedAt: "2026-10-01T03:00:00.000Z",
  sessions: [],
  passed: 0,
  debts: 0,
  streak: 0,
  ...over,
});

describe("numbers of the last warning", () => {
  it("OUT-01: minutes in sessions, tasks passed, open debts and the streak of the last 30 days", () => {
    const start = addHours(NOW, -48);
    const sessions = [
      session(start, addMinutes(start, 40)),
      session(addHours(NOW, -24), addHours(NOW, -23)),
    ];
    expect(exitFacts(work({ sessions, passed: 87, debts: 3, streak: 5 }), NOW)).toEqual({
      days: 30,
      minutes: 100,
      passed: 87,
      debts: 3,
      streak: 5,
    });
  });

  it("OUT-01: only the part of a session that lies in those days", () => {
    const since = addHours(NOW, -30 * 24);
    const sessions = [
      session(addMinutes(since, -30), addMinutes(since, 10)),
      session(addMinutes(since, -60), addMinutes(since, -20)),
    ];
    expect(exitFacts(work({ sessions }), NOW).minutes).toBe(10);
  });

  it("OUT-01, SESS-12: a session that is open counts until now, at most until it lapses", () => {
    const open = (minutes: number, active = true) =>
      exitFacts(work({ sessions: [session(addMinutes(NOW, -minutes), null, { active })] }), NOW)
        .minutes;
    expect(open(25)).toBe(25);
    expect(open(90)).toBe(60);
    // Its task is over: nobody knows how long that session was.
    expect(open(25, false)).toBe(0);
  });

  it("OUT-01: a younger contract counts from its signing, started days as whole ones", () => {
    const days = (signedAt: string) => exitFacts(work({ signedAt }), NOW).days;
    expect(days(addHours(NOW, -1))).toBe(1);
    expect(days(NOW)).toBe(1);
    expect(days(addHours(NOW, -25))).toBe(2);
    expect(days(addHours(NOW, -48))).toBe(2);
    expect(days(addDays("2026-12-31", -40).concat("T00:00:00.000Z"))).toBe(30);
  });

  it("OUT-01: whole minutes", () => {
    const start = "2026-12-30T13:00:00.000Z";
    const sessions = [session(start, "2026-12-30T13:10:40.000Z")];
    expect(exitFacts(work({ sessions }), NOW).minutes).toBe(10);
  });
});
