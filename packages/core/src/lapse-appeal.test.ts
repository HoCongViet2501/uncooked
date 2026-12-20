import { describe, expect, it } from "vitest";
import { windowAlerts } from "./alerts";
import { expireAppeals, requestAppeal } from "./appeal";
import {
  openSession,
  sessionAllowedDomains,
  sessionTick,
  startTask,
  submitTask,
  type WorkState,
} from "./session";
import { daysIn, makeDay, makeTask } from "./testing";
import { addMinutes } from "./time";
import type { Appeal, Session, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const AT = "2026-12-07T13:00:00.000Z"; // 20:00 in Vietnam
const ctx = { days: daysIn(VN) };
const work = (
  tasks: Task[],
  sessions: Session[] = [],
  appeals: Appeal[] = [],
): WorkState & { appeals: Appeal[] } => ({
  tasks,
  sessions,
  appeals,
});
function ok<T>(r: { ok: true; value: T } | { ok: false; code: string }): T {
  if (!r.ok) throw new Error(r.code);
  return r.value;
}

describe("SESS-12: a session lapses at OVERTIME_FACTOR × timebox", () => {
  const task = makeTask({ timeboxMin: 35, allowedDomains: ["youtube.com"] });
  const started = ok(startTask(work([task]), task.id ?? "", AT)).state;

  it("SESS-12: the session is open until 70 minutes, then lapses", () => {
    expect(openSession(started, addMinutes(AT, 69))).not.toBeNull();
    expect(openSession(started, addMinutes(AT, 70))).toBeNull();
    expect(sessionAllowedDomains(started, addMinutes(AT, 69))).toEqual(["youtube.com"]);
    expect(sessionAllowedDomains(started, addMinutes(AT, 70))).toEqual([]);
  });

  it("SESS-12: the tick ends the session at its lapse time and flags overtime once", () => {
    const tick = sessionTick(started, addMinutes(AT, 75));
    expect(tick.state.sessions[0]).toMatchObject({
      endedAt: addMinutes(AT, 70),
      overtimeAt: addMinutes(AT, 70),
    });
    expect(tick.state.tasks[0]?.status).toBe("active");
    expect(tick.events).toEqual([{ type: "OVERTIME_FLAGGED", taskId: task.id }]);
    expect(sessionTick(tick.state, addMinutes(AT, 80))).toEqual({ state: tick.state, events: [] });
  });

  it("SESS-12: submitting after the lapse needs a new session", () => {
    expect(submitTask(started, task.id ?? "", addMinutes(AT, 71))).toEqual({
      ok: false,
      code: "NOT_IN_SESSION",
    });
    const restarted = ok(startTask({ ...started, appeals: [] }, task.id ?? "", addMinutes(AT, 72)));
    expect(restarted.state.sessions[0]).toMatchObject({
      endedAt: addMinutes(AT, 70),
      overtimeAt: addMinutes(AT, 70),
    });
    expect(restarted.events).toEqual([{ type: "OVERTIME_FLAGGED", taskId: task.id }]);
    expect(
      ok(submitTask(restarted.state, task.id ?? "", addMinutes(AT, 80))).state.tasks[0]?.status,
    ).toBe("submitted");
  });

  it("SESS-12: a lapsed session does not block another task", () => {
    const other = makeTask();
    const out = ok(
      startTask(
        { tasks: [task, other], sessions: started.sessions, appeals: [] },
        other.id ?? "",
        addMinutes(AT, 90),
      ),
    );
    expect(openSession(out.state, addMinutes(AT, 90))?.taskId).toBe(other.id);
  });

  it("SESS-12: a lapsed session does not count as started for late_start", () => {
    const early = ok(startTask(work([task]), task.id ?? "", addMinutes(AT, -120))).state; // 18:00, lapses 19:10
    const day = makeDay("2026-12-07", VN);
    expect(windowAlerts({ today: day, ...early }, addMinutes(AT, 30))).toEqual([
      {
        type: "VIOLATION",
        kind: "late_start",
        key: "2026-12-07:d1",
        date: "2026-12-07",
        windowId: "d1",
      },
    ]);
  });
});

describe("APL-07: no start while an appeal is pending", () => {
  const VERDICT = "2026-12-07T13:40:00.000Z";
  const fail = {
    attemptNo: 1,
    submittedAt: addMinutes(VERDICT, -5),
    verdict: "fail" as const,
    verdictAt: VERDICT,
    verifier: "ai_text",
  };

  it("APL-07: the appealed task cannot be restarted until the appeal is resolved", () => {
    const task = makeTask({ status: "active", attempts: 1, submissions: [fail] });
    const appealed = ok(
      requestAppeal(
        { tasks: [task], ledger: [], appeals: [], sessions: [] },
        task.id ?? "",
        ctx,
        addMinutes(VERDICT, 1),
      ),
    ).state;
    expect(startTask(appealed, task.id ?? "", addMinutes(VERDICT, 2))).toEqual({
      ok: false,
      code: "APPEAL_PENDING",
    });
  });

  it("APL-07: the variant of an appealed task cannot be started either", () => {
    const task = makeTask({
      status: "failed",
      attempts: 2,
      submissions: [
        { ...fail, verifier: "quiz" },
        { ...fail, attemptNo: 2 },
      ],
    });
    const variant = makeTask({
      isDebt: true,
      debtSince: "2026-12-07",
      originTaskId: task.id ?? null,
    });
    const appealed = ok(
      requestAppeal(
        { tasks: [task, variant], ledger: [], appeals: [], sessions: [] },
        task.id ?? "",
        ctx,
        addMinutes(VERDICT, 1),
      ),
    ).state;
    expect(startTask(appealed, variant.id ?? "", addMinutes(VERDICT, 2))).toEqual({
      ok: false,
      code: "APPEAL_PENDING",
    });
  });

  it("APL-07: an appeal past T + 15 is closed as lost, and the task can start again", () => {
    const task = makeTask({ status: "active", attempts: 1, submissions: [fail] });
    const appealed = ok(
      requestAppeal(
        { tasks: [task], ledger: [], appeals: [], sessions: [] },
        task.id ?? "",
        ctx,
        addMinutes(VERDICT, 1),
      ),
    ).state;
    const T = "2026-12-07T17:00:00.000Z";
    expect(expireAppeals(appealed, ctx, addMinutes(T, 15))).toEqual({
      state: appealed,
      events: [],
    });
    const expired = expireAppeals(appealed, ctx, addMinutes(T, 16));
    expect(expired.state.appeals[0]).toMatchObject({
      result: "lost",
      resolvedAt: addMinutes(T, 16),
    });
    expect(expired.events).toEqual([{ type: "APPEAL_RESOLVED", taskId: task.id, won: false }]);
    expect(startTask(expired.state, task.id ?? "", addMinutes(T, 17)).ok).toBe(true);
  });
});
