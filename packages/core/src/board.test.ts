import { describe, expect, it } from "vitest";
import type { AppealState } from "./appeal";
import { canAppeal, dayBoard, dayPhase, leftUnsubmitted, sessionVoided } from "./board";
import { daysIn, makeTask, passed, submitted } from "./testing";
import type { DayPlanState, Session, Submission, Task } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NOW = "2026-12-07T13:30:00.000Z"; // 20:30 on Monday 7 December in Vietnam
const days = daysIn(VN, "2026-12-07", "2026-12-07");
const day = days[0];
if (day === undefined) throw new Error("no day");

const state = (tasks: Task[], sessions: Session[] = []): AppealState => ({
  tasks,
  sessions,
  appeals: [],
  ledger: [],
});
const board = (s: AppealState, windowOf: (id: string) => string | null = () => null) =>
  dayBoard(s, day, windowOf, { days }, NOW);
const ids = (b: ReturnType<typeof board>) => b.items.map((i) => i.taskId);
const session = (taskId: string): Session => ({
  taskId,
  startedAt: "2026-12-07T13:20:00.000Z",
  endedAt: null,
  violationCount: 0,
  overtimeAt: null,
});
const debt = (id: string, debtSince: string, over: Partial<Task> = {}) =>
  makeTask({ id, date: debtSince, isDebt: true, debtSince, ...over });

describe("board", () => {
  it("BOARD-01: debts by age, then today's tasks by window, then what is closed", () => {
    const [first, second] = [day.windows[0]?.id ?? "", "later"];
    const windows: Record<string, string> = { late: second, early: first };
    const tasks = [
      passed("2026-12-07T13:05:00.000Z", "2026-12-07T13:10:00.000Z", { id: "done" }),
      makeTask({ id: "late" }),
      makeTask({ id: "early" }),
      debt("new-debt", "2026-12-06"),
      debt("old-debt", "2026-12-04"),
      makeTask({ id: "sick", status: "cancelled", cancelReason: "sick" }),
    ];
    const b = board(state(tasks), (id) => windows[id] ?? null);
    expect(ids(b)).toEqual(["old-debt", "new-debt", "early", "late", "done"]);
    expect(b.items.map((i) => i.closed)).toEqual([false, false, false, false, true]);
  });

  it("BOARD-01: within a window by creation, then by id, so a reload never reorders", () => {
    const tasks = [
      makeTask({ id: "c" }),
      makeTask({ id: "b" }),
      makeTask({ id: "a", createdAt: "2026-12-06T18:00:00.000Z" }),
    ];
    expect(ids(board(state(tasks)))).toEqual(["b", "c", "a"]);
  });

  it("BOARD-01: a debt closed today is shown, one closed before is not", () => {
    const at = (when: string, id: string) =>
      passed(when, when, { id, date: "2026-12-04", isDebt: true, debtSince: "2026-12-04" });
    const tasks = [
      at("2026-12-07T13:00:00.000Z", "today"),
      at("2026-12-06T13:00:00.000Z", "yesterday"),
      // Of another day, neither debt nor decided today: tomorrow's or a settled one.
      makeTask({ id: "other-day", date: "2026-12-08" }),
    ];
    expect(ids(board(state(tasks)))).toEqual(["today"]);
  });

  it("BOARD-02: what counts for today, and open debts", () => {
    const tasks = [
      passed("2026-12-07T13:05:00.000Z", "2026-12-07T13:10:00.000Z"),
      passed("2026-12-07T13:05:00.000Z", "2026-12-07T13:10:00.000Z", {
        isDebt: true,
        debtSince: "2026-12-06",
      }),
      debt("d", "2026-12-06"),
      submitted("2026-12-07T13:20:00.000Z"),
    ];
    expect(board(state(tasks))).toMatchObject({ done: 1, debts: 1 });
  });

  it("BOARD-03: says why a task cannot start, and what comes next", () => {
    const tasks = [makeTask({ id: "today" }), debt("old", "2026-12-04"), debt("new", "2026-12-06")];
    const b = board(state(tasks));
    expect(b.items).toMatchObject([
      { taskId: "old", blocked: null },
      { taskId: "new", blocked: "OLDEST_DEBT_FIRST" },
      { taskId: "today", blocked: "DEBT_FIRST" },
    ]);
    expect(b.next).toBe("old");
  });

  it("BOARD-03: the open session goes on; nothing else starts beside it", () => {
    const tasks = [makeTask({ id: "a" }), makeTask({ id: "b", status: "active" })];
    const b = board(state(tasks, [session("b")]));
    expect(b.items).toMatchObject([
      { taskId: "a", blocked: "ANOTHER_TASK_ACTIVE" },
      { taskId: "b", blocked: null },
    ]);
    expect(b.next).toBe("b");
  });

  it("BOARD-03: an appeal that ran out no longer blocks, as when starting (APL-07)", () => {
    const at = "2026-12-07T13:00:00.000Z";
    const failed = makeTask({
      id: "t",
      status: "active",
      attempts: 1,
      submissions: [
        { attemptNo: 1, submittedAt: at, verdict: "fail", verdictAt: at, verifier: "ai_text" },
      ],
    });
    const appeals = [
      { id: "a", taskId: "t", attemptNo: 1, requestedAt: at, result: null, resolvedAt: null },
    ];
    const s = { ...state([failed]), appeals };
    const blocked = (now: string) => dayBoard(s, day, () => null, { days }, now).items[0]?.blocked;
    expect(blocked("2026-12-07T17:15:00.000Z")).toBe("APPEAL_PENDING");
    expect(blocked("2026-12-07T17:15:01.000Z")).toBeNull();
  });

  it("BOARD-03: a submission that is being graded is neither blocked nor next", () => {
    const tasks = [submitted("2026-12-07T13:20:00.000Z", { id: "a" })];
    const b = board(state(tasks));
    expect(b.items).toEqual([{ taskId: "a", blocked: "NOT_STARTABLE", closed: false }]);
    expect(b.next).toBeNull();
  });
});

describe("what stands before the first task", () => {
  const plan = (over: Partial<DayPlanState> = {}): DayPlanState => ({
    ...day,
    planAfter: null,
    plannedAt: null,
    settledAt: null,
    quotaMet: null,
    streakAfter: null,
    ...over,
  });
  // The window of the day is 20:00 to 22:00, so its last chance for a plan is 20:15 (PLAN-12).
  it.each([
    ["2026-12-06T16:59:59.000Z", null, "not_started"],
    ["2026-12-06T17:00:00.000Z", null, "planning"],
    ["2026-12-07T13:15:00.000Z", null, "planning"],
    ["2026-12-07T13:15:01.000Z", null, "unplanned"],
    ["2026-12-07T13:15:01.000Z", "2026-12-06T17:11:00.000Z", "open"],
    ["2026-12-07T17:00:00.000Z", "2026-12-06T17:11:00.000Z", "ended"],
    ["2026-12-06T16:59:59.000Z", "2026-12-06T10:00:00.000Z", "not_started"],
  ] as const)("BOARD-06: at %s, planned at %s, the day is %s", (now, plannedAt, phase) => {
    expect(dayPhase(plan({ plannedAt }), now)).toBe(phase);
  });

  it("BOARD-06: a day without windows needs no plan", () => {
    expect(dayPhase(plan({ windows: [], quota: 0 }), NOW)).toBe("open");
  });
});

describe("a session that closed", () => {
  const active = (over: Partial<Task> = {}) =>
    makeTask({ id: "t", status: "active", timeboxMin: 30, ...over });
  const lapse = "2026-12-07T14:20:00.000Z";
  const second: Partial<Task> = {
    attempts: 1,
    submissions: [
      {
        attemptNo: 1,
        submittedAt: "2026-12-07T13:10:00.000Z",
        verdict: "fail",
        verdictAt: "2026-12-07T13:12:00.000Z",
        verifier: "quiz",
      },
    ],
  };

  it("BOARD-07: is told when nothing was handed in, also on the second attempt", () => {
    expect(leftUnsubmitted(state([active()], [session("t")]), "t", NOW)).toBe(false);
    expect(leftUnsubmitted(state([active()], [session("t")]), "t", lapse)).toBe(true);
    expect(leftUnsubmitted(state([active(second)], [session("t")]), "t", lapse)).toBe(true);
  });

  it("BOARD-07: is no news when it ended by handing in, was cancelled, or never was", () => {
    const before = { ...session("t"), startedAt: "2026-12-07T13:00:00.000Z" };
    const ended = { ...before, endedAt: "2026-12-07T13:10:00.000Z" };
    expect(leftUnsubmitted(state([active(second)], [ended]), "t", lapse)).toBe(false);
    expect(leftUnsubmitted(state([active()]), "t", lapse)).toBe(false);
    const voided = active({ status: "scheduled" });
    expect(leftUnsubmitted(state([voided], [ended]), "t", lapse)).toBe(false);
  });
});

describe("voided session", () => {
  it("BOARD-08: the last session was voided and the task was not started again", () => {
    const voided = { ...session("t"), violationCount: 3, endedAt: "2026-12-07T13:25:00.000Z" };
    const earlier = { ...voided, startedAt: "2026-12-07T13:00:00.000Z", violationCount: 0 };
    const again = { ...session("t"), startedAt: "2026-12-07T13:29:00.000Z" };
    const waiting = [makeTask({ id: "t" })];
    const running = [makeTask({ id: "t", status: "active" })];
    expect(sessionVoided(state(waiting, [voided, earlier]), "t")).toBe(true);
    expect(sessionVoided(state(running, [voided, again]), "t")).toBe(false);
    expect(sessionVoided(state(waiting, [earlier]), "t")).toBe(false);
    expect(sessionVoided(state(waiting, [{ ...voided, taskId: "x" }]), "t")).toBe(false);
    expect(sessionVoided(state(waiting), "t")).toBe(false);
  });
});

describe("appeal button", () => {
  const failed = (verifier: string): Task => {
    const submission: Submission = {
      attemptNo: 1,
      submittedAt: "2026-12-07T13:00:00.000Z",
      verdict: "fail",
      verdictAt: "2026-12-07T13:05:00.000Z",
      verifier,
    };
    return makeTask({ id: "t", status: "active", attempts: 1, submissions: [submission] });
  };

  it("BOARD-04: offers an appeal only when it would be accepted", () => {
    const ctx = { days };
    expect(canAppeal(state([failed("ai_text")]), "t", ctx, NOW)).toBe(true);
    expect(canAppeal(state([failed("quiz")]), "t", ctx, NOW)).toBe(false);
    // Starting again closes the window (APL-04).
    expect(canAppeal(state([failed("ai_text")], [session("t")]), "t", ctx, NOW)).toBe(false);
    expect(canAppeal(state([makeTask({ id: "t" })]), "t", ctx, NOW)).toBe(false);
  });
});
