import { describe, expect, it } from "vitest";
import { windowAlerts } from "./alerts";
import { makeDay, makeTask } from "./testing";
import { addMinutes } from "./time";
import type { DaySnapshot, Session, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const today = makeDay("2026-12-07", VN); // window d1 20:00–21:00 = 13:00Z–14:00Z
const S = "2026-12-07T13:00:00.000Z";
const at = (m: number) => addMinutes(S, m);
const todo = makeTask();
const KEY = "2026-12-07:d1";

const session = (startMin: number, endMin: number | null, taskId = todo.id ?? ""): Session => ({
  taskId,
  startedAt: at(startMin),
  endedAt: endMin === null ? null : at(endMin),
  violationCount: 0,
  overtimeAt: null,
});
const alerts = (
  now: string,
  tasks: Task[] = [todo],
  sessions: Session[] = [],
  day: DaySnapshot = today,
) => windowAlerts({ today: day, tasks, sessions }, now);

describe("window alerts", () => {
  it("SESS-02: 15 minutes into the window without a start gives REMIND_START", () => {
    expect(alerts(at(14))).toEqual([]);
    expect(alerts(at(15))).toEqual([
      { type: "REMIND_START", date: "2026-12-07", windowId: "d1", key: KEY },
    ]);
  });

  it("SESS-03: 30 minutes without a start gives one late_start per window (same key)", () => {
    const late = {
      type: "VIOLATION",
      kind: "late_start",
      key: KEY,
      date: "2026-12-07",
      windowId: "d1",
    };
    expect(alerts(at(30))).toEqual([late]);
    const active = makeTask({ id: todo.id, status: "active" });
    expect(alerts(at(41), [active], [session(40, null)])).toEqual([late]);
  });

  it("SESS-09: starting a debt task at 20:10 counts as starting the window", () => {
    const debt = makeTask({ isDebt: true, debtSince: "2026-12-06", status: "active" });
    const sessions = [session(10, null, debt.id)];
    expect(alerts(at(15), [debt, todo], sessions)).toEqual([]);
    expect(alerts(at(30), [debt, todo], sessions)).toEqual([]);
  });

  it("SESS-10: idle 15 minutes after finishing a task gives IDLE_REMIND, not a violation", () => {
    const done = makeTask({ status: "submitted" });
    const sessions = [session(5, 40, done.id)];
    expect(alerts(at(54), [done, todo], sessions)).toEqual([]);
    expect(alerts(at(55), [done, todo], sessions)).toEqual([
      {
        type: "IDLE_REMIND",
        date: "2026-12-07",
        windowId: "d1",
        key: `${KEY}:${at(40)}`,
        since: at(40),
      },
    ]);
  });

  it("SESS-11: nothing left to do (debt included) means no reminders at all", () => {
    const done = makeTask({ status: "passed" });
    expect(alerts(at(20), [done])).toEqual([]);
    expect(alerts(at(35), [done])).toEqual([]);
    expect(alerts(at(55), [done], [session(5, 40, done.id)])).toEqual([]);
  });

  it("a session running since before the window counts as started; the window end is outside", () => {
    const active = makeTask({ id: todo.id, status: "active" });
    expect(alerts(at(35), [active], [session(-10, null)])).toEqual([]);
    expect(alerts(at(60))).toEqual([]);
  });

  it("a sick day (no windows) or a missing day gives nothing", () => {
    expect(alerts(at(35), [todo], [], { ...today, windows: [], quota: 0 })).toEqual([]);
    expect(windowAlerts({ today: null, tasks: [todo], sessions: [] }, at(35))).toEqual([]);
  });

  it("SESS-02: New York on the DST end day uses the real window start", () => {
    const ny = makeDay("2026-11-01", "America/New_York"); // 20:00 EST = 2026-11-02T01:00Z
    expect(
      windowAlerts(
        { today: ny, tasks: [makeTask({ date: "2026-11-01" })], sessions: [] },
        "2026-11-02T01:15:00.000Z",
      ),
    ).toEqual([{ type: "REMIND_START", date: "2026-11-01", windowId: "d7", key: "2026-11-01:d7" }]);
  });
});
