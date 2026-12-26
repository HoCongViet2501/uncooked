import { describe, expect, it } from "vitest";
import { applyVerdict } from "./debt";
import { blockPolicy, isDomainBlocked } from "./enforcement";
import { decideSubmission } from "./grading";
import {
  openSession,
  recordOffTask,
  sessionAllowedDomains,
  sessionTick,
  startTask,
  submitTask,
  type WorkState,
} from "./session";
import { daysIn, makeTask, submitted } from "./testing";
import { addMinutes } from "./time";
import type { Appeal, LedgerEntry, Session, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const AT = "2026-12-07T13:00:00.000Z"; // 20:00 in Vietnam

function ok<T>(r: { ok: true; value: T } | { ok: false; code: string }): T {
  if (!r.ok) throw new Error(r.code);
  return r.value;
}
const work = (tasks: Task[], sessions: Session[] = []): WorkState & { appeals: Appeal[] } => ({
  tasks,
  sessions,
  appeals: [],
});
const verdict = (task: Task, attemptNo: number, v: "pass" | "fail", at: string) => ({
  taskId: task.id ?? "",
  attemptNo,
  verdict: v,
  verdictAt: at,
});

describe("work sessions", () => {
  it("SESS-01: starting another task while a session is open is rejected", () => {
    const a = makeTask();
    const b = makeTask();
    const started = ok(startTask(work([a, b]), a.id ?? "", AT)).state;
    expect(startTask(started, b.id ?? "", addMinutes(AT, 5))).toEqual({
      ok: false,
      code: "ANOTHER_TASK_ACTIVE",
    });
  });

  it("SESS-01: an active task without a session (after a failed attempt) does not block others", () => {
    const retry = makeTask({ status: "active", attempts: 1 });
    const other = makeTask();
    const out = ok(startTask(work([retry, other]), other.id ?? "", AT));
    expect(openSession(out.state, AT)?.taskId).toBe(other.id);
  });

  it("starting creates a session; starting the same task again changes nothing", () => {
    const a = makeTask();
    const out = ok(startTask(work([a]), a.id ?? "", AT));
    expect(out.state.tasks[0]).toMatchObject({ status: "active", quizVersion: 1 });
    expect(out.state.sessions).toEqual([
      { taskId: a.id, startedAt: AT, endedAt: null, violationCount: 0, overtimeAt: null },
    ]);
    expect(startTask(out.state, a.id ?? "", addMinutes(AT, 1))).toEqual({ ok: true, value: out });
  });

  it("DEBT-01: starting a regular task while debt is open is rejected", () => {
    const debt = makeTask({ isDebt: true, debtSince: "2026-12-06" });
    const regular = makeTask();
    expect(startTask(work([debt, regular]), regular.id ?? "", AT)).toEqual({
      ok: false,
      code: "DEBT_FIRST",
    });
  });

  it("finished, unknown or submitted tasks cannot be started", () => {
    const done = makeTask({ status: "passed" });
    const waiting = makeTask({ status: "submitted" });
    expect(startTask(work([done]), done.id ?? "", AT)).toEqual({
      ok: false,
      code: "NOT_STARTABLE",
    });
    expect(startTask(work([waiting]), waiting.id ?? "", AT)).toEqual({
      ok: false,
      code: "NOT_STARTABLE",
    });
    expect(startTask(work([]), "nope", AT)).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("a session left open on a task that is no longer active is closed and does not block", () => {
    const cancelled = makeTask({ status: "cancelled", cancelReason: "bankrupt" });
    const next = makeTask();
    const stale: Session = {
      id: "s1",
      taskId: cancelled.id ?? "",
      startedAt: addMinutes(AT, -30),
      endedAt: null,
      violationCount: 0,
      overtimeAt: null,
    };
    const out = ok(startTask(work([cancelled, next], [stale]), next.id ?? "", AT));
    expect(out.state.sessions[0]?.endedAt).toBe(addMinutes(AT, -30)); // closed at its start
    expect(openSession(out.state, AT)?.taskId).toBe(next.id);
  });

  it("SESS-04: an off-task domain in a session is a violation counted 1, 2, …", () => {
    const a = makeTask();
    let state = ok(startTask(work([a]), a.id ?? "", AT)).state;
    const first = recordOffTask(state, "reddit.com", addMinutes(AT, 3));
    expect(first.events).toEqual([
      {
        type: "VIOLATION",
        kind: "off_task",
        key: `${a.id}:${AT}:1`,
        taskId: a.id,
        domain: "reddit.com",
        count: 1,
      },
    ]);
    state = first.state;
    expect(recordOffTask(state, "reddit.com", addMinutes(AT, 4)).events[0]).toMatchObject({
      count: 2,
    });
  });

  it("SESS-05: the third violation voids the session; the task is rescheduled, attempts unchanged", () => {
    const a = makeTask({ status: "active", attempts: 1 });
    let state = ok(startTask(work([a]), a.id ?? "", AT)).state;
    state = recordOffTask(state, "x.com", addMinutes(AT, 1)).state;
    state = recordOffTask(state, "x.com", addMinutes(AT, 2)).state;
    const third = recordOffTask(state, "x.com", addMinutes(AT, 3));
    expect(third.state.tasks[0]).toMatchObject({ status: "scheduled", attempts: 1 });
    expect(third.state.sessions[0]).toMatchObject({
      endedAt: addMinutes(AT, 3),
      violationCount: 3,
    });
    expect(third.events.map((e) => e.type)).toEqual(["VIOLATION", "SESSION_VOIDED"]);
    expect(openSession(third.state, AT)).toBeNull();
    const restart = ok(startTask(third.state, a.id ?? "", addMinutes(AT, 10))).state;
    expect(openSession(restart, AT)).toMatchObject({
      startedAt: addMinutes(AT, 10),
      violationCount: 0,
    });
  });

  it("SESS-06: without an open session an off-task domain is not a violation", () => {
    const state = work([makeTask()]);
    expect(recordOffTask(state, "reddit.com", AT)).toEqual({ state, events: [] });
  });

  it("SESS-07: reaching twice the timebox flags overtime once per session", () => {
    const a = makeTask({ timeboxMin: 35 });
    const state = ok(startTask(work([a]), a.id ?? "", AT)).state;
    expect(sessionTick(state, addMinutes(AT, 69)).events).toEqual([]);
    const flagged = sessionTick(state, addMinutes(AT, 70));
    expect(flagged.events).toEqual([{ type: "OVERTIME_FLAGGED", taskId: a.id }]);
    expect(sessionTick(flagged.state, addMinutes(AT, 80))).toEqual({
      state: flagged.state,
      events: [],
    });
  });

  it("SESS-08: submitting after the timebox (before the session lapses) is allowed", () => {
    const a = makeTask({ timeboxMin: 35 });
    const state = ok(startTask(work([a]), a.id ?? "", AT)).state;
    const out = ok(submitTask(state, a.id ?? "", addMinutes(AT, 50)));
    expect(out.state.tasks[0]?.status).toBe("submitted");
    expect(out.events).toEqual([]);
  });

  it("submitting needs an open session on that task", () => {
    const a = makeTask({ status: "active", attempts: 1 });
    expect(submitTask(work([a]), a.id ?? "", AT)).toEqual({ ok: false, code: "NOT_IN_SESSION" });
    expect(submitTask(work([a]), "nope", AT)).toEqual({ ok: false, code: "NOT_FOUND" });
  });

  it("ENF-16: the open session's allowedDomains are open even if blacklisted", () => {
    const a = makeTask({ allowedDomains: ["youtube.com"] });
    const state = ok(startTask(work([a]), a.id ?? "", AT)).state;
    const contract = { blockMode: "blacklist" as const, blacklist: ["youtube.com"], whitelist: [] };
    const during = blockPolicy("DEBT_LOCK", contract, {
      alwaysAllow: [],
      sessionAllowed: sessionAllowedDomains(state, AT),
    });
    expect(isDomainBlocked(during, "youtube.com")).toBe(false);
    const after = ok(submitTask(state, a.id ?? "", addMinutes(AT, 30))).state;
    expect(sessionAllowedDomains(after, AT)).toEqual([]);
  });
});

describe("attempts", () => {
  const ctx = { days: daysIn(VN) };
  const ledger: LedgerEntry[] = [];

  it("ATT-01: a failed first attempt leaves attempts = 1 and returns the task to active", () => {
    const a = makeTask();
    let state = ok(startTask(work([a]), a.id ?? "", AT)).state;
    state = ok(submitTask(state, a.id ?? "", addMinutes(AT, 30))).state;
    expect(state.tasks[0]).toMatchObject({ status: "submitted", attempts: 1 });
    expect(state.tasks[0]?.submissions).toEqual([
      {
        attemptNo: 1,
        submittedAt: addMinutes(AT, 30),
        verdict: null,
        verdictAt: null,
        verifier: null,
      },
    ]);
    const graded = applyVerdict(
      { ...state, ledger },
      verdict(a, 1, "fail", addMinutes(AT, 32)),
      ctx,
    );
    expect(graded.state.tasks[0]).toMatchObject({ status: "active", attempts: 1 });
    expect(openSession(graded.state, AT)).toBeNull();
  });

  it("ATT-02: a failed second attempt fails the task and requests a variant", () => {
    const a = makeTask();
    let state = { ...ok(startTask(work([a]), a.id ?? "", AT)).state, ledger };
    state = { ...state, ...ok(submitTask(state, a.id ?? "", addMinutes(AT, 20))).state };
    state = applyVerdict(state, verdict(a, 1, "fail", addMinutes(AT, 21)), ctx).state;
    state = { ...state, ...ok(startTask(state, a.id ?? "", addMinutes(AT, 25))).state };
    state = { ...state, ...ok(submitTask(state, a.id ?? "", addMinutes(AT, 40))).state };
    const out = applyVerdict(state, verdict(a, 2, "fail", addMinutes(AT, 41)), ctx);
    expect(out.state.tasks[0]).toMatchObject({ status: "failed", attempts: 2 });
    expect(out.state.tasks[1]).toMatchObject({
      isDebt: true,
      originTaskId: a.id,
      status: "scheduled",
    });
    expect(out.events.map((e) => e.type)).toEqual(["TASK_VARIANT_REQUESTED"]);
  });

  it("ATT-03: the retry uses a new quiz set; a voided restart within the attempt keeps it", () => {
    const a = makeTask({ status: "active", attempts: 1, quizVersion: 1 });
    let state = ok(startTask(work([a]), a.id ?? "", AT)).state;
    expect(state.tasks[0]?.quizVersion).toBe(2);
    for (const m of [1, 2, 3]) state = recordOffTask(state, "x.com", addMinutes(AT, m)).state;
    state = ok(startTask(state, a.id ?? "", addMinutes(AT, 10))).state;
    expect(state.tasks[0]?.quizVersion).toBe(2);
  });

  it("ATT-04: an accepted solution with a failed quiz is a failed attempt", () => {
    const verifiers = ["leetcode_ac", "quiz"];
    expect(decideSubmission(verifiers, { leetcode_ac: "pass", quiz: "fail" })).toEqual({
      verdict: "fail",
      verifier: "quiz",
    });
    expect(decideSubmission(verifiers, { leetcode_ac: "pass", quiz: "pass" })).toEqual({
      verdict: "pass",
      verifier: null,
    });
  });
});

it("VER-13: after 30 submissions in 24 hours nothing new starts", () => {
  const old = (minutesAgo: number, n: number) =>
    Array.from({ length: n }, () => submitted(addMinutes(AT, -minutesAgo), { status: "passed" }));
  const next = makeTask();
  const start = (tasks: Task[]) => startTask(work([...tasks, next]), next.id ?? "", AT);
  expect(start([...old(60, 29), ...old(24 * 60, 5)]).ok).toBe(true);
  expect(start(old(60, 30))).toEqual({ ok: false, code: "ATTEMPT_LIMIT" });
  // The session that is already open goes on.
  const open = makeTask({ status: "active" });
  const session = {
    taskId: open.id ?? "",
    startedAt: AT,
    endedAt: null,
    violationCount: 0,
    overtimeAt: null,
  };
  expect(startTask(work([...old(60, 30), open], [session]), open.id ?? "", AT).ok).toBe(true);
});
