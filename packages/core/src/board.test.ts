import { describe, expect, it } from "vitest";
import type { AppealState } from "./appeal";
import { canAppeal, dayBoard } from "./board";
import { daysIn, makeTask, passed, submitted } from "./testing";
import type { Session, Submission, Task } from "./types";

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
  dayBoard(s, day, windowOf, NOW);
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

  it("BOARD-03: a submission that is being graded is neither blocked nor next", () => {
    const tasks = [submitted("2026-12-07T13:20:00.000Z", { id: "a" })];
    const b = board(state(tasks));
    expect(b.items).toEqual([{ taskId: "a", blocked: "NOT_STARTABLE", closed: false }]);
    expect(b.next).toBeNull();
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
