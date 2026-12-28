import { describe, expect, it } from "vitest";
import { buildDaySnapshot, newDayPlan, rolloverStep } from "./plan";
import {
  type Candidate,
  dayToPlan,
  type GivenTask,
  offerCandidates,
  type PlannerContext,
  type PlannerType,
  planDue,
  planSlots,
  reviewsDue,
  roadmapWeek,
  targetDifficulty,
  templatePicks,
} from "./planner";
import { addMinutes } from "./time";
import type { ScheduleWindow } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const DATE = "2026-12-08"; // Tuesday
const schedule: ScheduleWindow[] = [
  { id: "late", weekday: 2, start: "20:00", end: "21:00" },
  { id: "early", weekday: 2, start: "07:00", end: "09:00" },
];
const day = (tz = VN, restDay = false) =>
  newDayPlan(
    buildDaySnapshot({ date: DATE, tz, schedule, tasksPerHour: 1, restDay }),
    "2026-12-07T17:10:00.000Z",
  );

const solve: PlannerType = {
  id: "solve",
  source: "leetcode_pool",
  timeboxMin: [20, 45],
  recall: false,
};
const review: PlannerType = {
  id: "review",
  source: "review_queue",
  timeboxMin: [15, 30],
  recall: false,
};
const practice: PlannerType = {
  id: "practice",
  source: "user_materials",
  timeboxMin: [25, 60],
  recall: false,
};
const recall: PlannerType = {
  id: "recall",
  source: "user_materials",
  timeboxMin: [10, 20],
  recall: true,
};

const problem = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id,
  source: "leetcode_pool",
  title: id,
  tags: [],
  difficulty: "medium",
  detail: "",
  ...over,
});
const chapter = (id: string): Candidate =>
  problem(id, { source: "user_materials", tags: [id], difficulty: null });
const given = (over: Partial<GivenTask>): GivenTask => ({
  taskType: "solve",
  candidateId: "p1",
  date: "2026-12-05",
  passedAt: null,
  failed: false,
  overtime: false,
  open: false,
  ...over,
});
const context = (over: Partial<PlannerContext> = {}): PlannerContext => ({
  date: DATE,
  tz: VN,
  types: [solve],
  pool: [],
  history: [],
  focus: [],
  weakAreas: [],
  level: "intermediate",
  seed: "user-1",
  ...over,
});
const ids = (ctx: PlannerContext, count = 1) => offerCandidates(ctx, count).map((o) => o.id);

describe("planner slots", () => {
  it.each([VN, NY])("PLAN-06: one slot per task, in window order (%s)", (tz) => {
    expect(planSlots(day(tz))).toEqual([
      { windowId: "early" },
      { windowId: "early" },
      { windowId: "late" },
    ]);
  });

  it("PLAN-06: a rest day has no slots and needs no AI", () => {
    const rest = day(VN, true);
    expect(planSlots(rest)).toEqual([]);
    expect(planDue(rest, "2026-12-07T17:10:00.000Z")).toBe("guard");
  });
});

describe("candidates", () => {
  it("PLAN-07: new problems first, then weak tags, then the right difficulty", () => {
    const pool = [
      problem("given-weak", { tags: ["graph"] }),
      problem("strong-easy", { difficulty: "easy" }),
      problem("strong-medium"),
      problem("weak-hard", { tags: ["graph"], difficulty: "hard" }),
      problem("weak-medium", { tags: ["graph"] }),
    ];
    const history = [given({ candidateId: "given-weak" })];
    expect(ids(context({ pool, history, weakAreas: ["graph"] }))).toEqual([
      "weak-medium",
      "weak-hard",
      "strong-medium",
      "strong-easy",
      "given-weak",
    ]);
  });

  it("PLAN-07: an exhausted pool repeats the problem given least often", () => {
    const pool = [problem("a"), problem("b")];
    const history = [
      given({ candidateId: "a" }),
      given({ candidateId: "a" }),
      given({ candidateId: "b" }),
    ];
    expect(ids(context({ pool, history }))).toEqual(["b", "a"]);
  });

  it("PLAN-07: chapters of the current week first, then the least used, then the weak ones", () => {
    const pool = ["c1", "c2", "c3", "c4"].map(chapter);
    const ctx = context({
      types: [practice],
      pool,
      focus: ["c3"],
      weakAreas: ["c4"],
      history: [given({ taskType: "practice", candidateId: "c1" })],
    });
    expect(ids(ctx)).toEqual(["c3", "c4", "c2", "c1"]);
  });

  it("PLAN-07: equal problems come in another order for another user or day", () => {
    const pool = Array.from({ length: 30 }, (_, i) => problem(`p${i}`));
    const one = ids(context({ pool }));
    expect(ids(context({ pool }))).toEqual(one);
    expect(ids(context({ pool, seed: "user-2" }))).not.toEqual(one);
    expect(ids(context({ pool, date: "2026-12-09" }))).not.toEqual(one);
  });

  it("PLAN-07: the offer is limited but leaves room for every task", () => {
    const pool = Array.from({ length: 200 }, (_, i) => problem(`p${i}`));
    expect(ids(context({ pool }))).toHaveLength(24);
    expect(ids(context({ pool }), 40)).toHaveLength(40);
  });
});

describe("reviews", () => {
  const passedOn = (at: string, taskType = "solve") => given({ taskType, passedAt: at });
  const types = [solve, review];
  const due = (history: GivenTask[], date = DATE, tz = VN) =>
    reviewsDue(context({ types, history, date, tz }));

  it("PLAN-08: a solved problem returns after 3, 7 and 21 days, then never", () => {
    // 23:30 on the 4th in Vietnam.
    const first = passedOn("2026-12-04T16:30:00.000Z");
    expect(due([first], "2026-12-06")).toEqual([]);
    expect(due([first], "2026-12-07")).toEqual(["p1"]);
    const second = [first, passedOn("2026-12-07T13:00:00.000Z", "review")];
    expect(due(second, "2026-12-13")).toEqual([]);
    expect(due(second, "2026-12-14")).toEqual(["p1"]);
    const third = [...second, passedOn("2026-12-14T13:00:00.000Z", "review")];
    expect(due(third, "2027-01-03")).toEqual([]);
    expect(due(third, "2027-01-04")).toEqual(["p1"]);
    expect(due([...third, passedOn("2027-01-04T13:00:00.000Z", "review")], "2027-06-01")).toEqual(
      [],
    );
  });

  it("PLAN-08: days are counted in the user's zone (New York)", () => {
    // 23:30 on the 3rd in New York, already the 4th in UTC.
    const history = [passedOn("2026-12-04T04:30:00.000Z")];
    expect(due(history, "2026-12-06", NY)).toEqual(["p1"]);
  });

  it("PLAN-08: a review type is offered only problems that are due", () => {
    const pool = [
      problem("p1", { source: "review_queue" }),
      problem("p2", { source: "review_queue" }),
    ];
    const history = [passedOn("2026-12-01T13:00:00.000Z")];
    expect(offerCandidates(context({ types, pool, history }), 1)).toEqual([
      { ...pool[0], types: ["review"] },
    ]);
  });

  it("PLAN-08: a review that is still open is not given again", () => {
    const history = [
      passedOn("2026-12-03T13:00:00.000Z"),
      given({ taskType: "review", date: "2026-12-06", open: true }),
    ];
    const pool = [problem("p1", { source: "review_queue" })];
    expect(ids(context({ types: [solve, review], pool, history }))).toEqual([]);
  });

  it("PLAN-08: a recall quiz only uses chapters with a passed task", () => {
    const pool = [chapter("c1"), chapter("c2")];
    const history = [
      given({ taskType: "practice", candidateId: "c2", passedAt: "2026-12-05T13:00:00.000Z" }),
    ];
    const offers = offerCandidates(context({ types: [practice, recall], pool, history }), 1);
    expect(offers.map((o) => [o.id, o.types])).toEqual([
      ["c1", ["practice"]],
      ["c2", ["practice", "recall"]],
    ]);
  });
});

describe("difficulty", () => {
  const bad = (date: string) => given({ date, failed: true });
  const slow = (date: string) => given({ date, passedAt: `${date}T13:00:00.000Z`, overtime: true });
  const good = (date: string) => given({ date, passedAt: `${date}T13:00:00.000Z` });

  it("PLAN-09: the level sets the target", () => {
    expect(targetDifficulty("beginner", [], DATE)).toBe("easy");
    expect(targetDifficulty("intermediate", [], DATE)).toBe("medium");
    expect(targetDifficulty("advanced", [], DATE)).toBe("hard");
  });

  it("PLAN-09: two bad results that outnumber the good ones lower it by one", () => {
    const two = [bad("2026-12-06"), slow("2026-12-07")];
    expect(targetDifficulty("advanced", two, DATE)).toBe("medium");
    expect(targetDifficulty("beginner", two, DATE)).toBe("easy");
    expect(targetDifficulty("advanced", [bad("2026-12-07")], DATE)).toBe("hard");
    expect(
      targetDifficulty("advanced", [...two, good("2026-12-05"), good("2026-12-06")], DATE),
    ).toBe("hard");
    // Older than 7 days.
    expect(targetDifficulty("advanced", [bad("2026-11-30"), bad("2026-11-30")], DATE)).toBe("hard");
  });
});

describe("template plan", () => {
  it("PLAN-11: fills every slot, alternating types, without repeating a pair", () => {
    const pool = [chapter("c1"), chapter("c2")];
    const history = [
      given({ taskType: "practice", candidateId: "c1", passedAt: "2026-12-05T13:00:00.000Z" }),
    ];
    const types = [practice, recall];
    const offers = offerCandidates(context({ types, pool, history }), 3);
    expect(templatePicks(3, offers, types)).toEqual([
      { taskType: "practice", candidateId: "c2", timeboxMin: 45 },
      { taskType: "recall", candidateId: "c1", timeboxMin: 15 },
      { taskType: "practice", candidateId: "c1", timeboxMin: 45 },
    ]);
  });

  it("PLAN-11: repeats candidates when there are fewer than tasks, and gives up only on none", () => {
    const types = [solve];
    const offers = offerCandidates(context({ types, pool: [problem("a")] }), 3);
    expect(templatePicks(3, offers, types).map((p) => p.candidateId)).toEqual(["a", "a", "a"]);
    expect(templatePicks(3, [], types)).toEqual([]);
  });
});

describe("what a day needs", () => {
  const first = "2026-12-08T00:00:00.000Z"; // 07:00 in Vietnam
  it("PLAN-11: AI until 10 minutes before the first window, then a template", () => {
    expect(planDue(day(), "2026-12-07T17:09:59.000Z")).toBeNull();
    expect(planDue(day(), "2026-12-07T17:10:00.000Z")).toBe("plan");
    expect(planDue(day(), addMinutes(first, -11))).toBe("plan");
    expect(planDue(day(), addMinutes(first, -10))).toBe("guard");
    // Even if another run is still planning it.
    expect(planDue({ ...day(), planAfter: addMinutes(first, 5) }, first)).toBe("guard");
    expect(planDue({ ...day(), plannedAt: first }, first)).toBeNull();
  });

  it("PLAN-12: a late plan leaves out windows that started over 15 minutes ago", () => {
    // Windows 07:00-09:00 (2 tasks) and 20:00-21:00 (1 task).
    expect(dayToPlan(day(), addMinutes(first, 15))).toEqual(day());
    const late = dayToPlan(day(), addMinutes(first, 16));
    expect(late.quota).toBe(1);
    expect(late.windows.map((w) => w.tasks)).toEqual([0, 1]);
    expect(planSlots(late)).toEqual([{ windowId: "late" }]);
  });

  it("PLAN-12: no work is handed out once the last window is well under way", () => {
    const last = day().windows.at(-1)?.startsAt ?? "";
    expect(planDue(day(), addMinutes(last, 15))).toBe("guard");
    expect(planDue(day(), addMinutes(last, 16))).toBeNull();
  });

  it("PLAN-07: the roadmap week counts from the first day of the contract", () => {
    const weeks = ["a", "b"];
    expect(roadmapWeek(weeks, "2026-12-01", "2026-12-07")).toBe("a");
    expect(roadmapWeek(weeks, "2026-12-01", "2026-12-08")).toBe("b");
    // A contract may run a little past its roadmap.
    expect(roadmapWeek(weeks, "2026-12-01", "2027-01-30")).toBe("b");
    expect(roadmapWeek([], "2026-12-01", "2026-12-08")).toBeNull();
  });

  it("PLAN-12: a day that ended without a plan is settled as a day off", () => {
    const over = "2026-12-08T17:00:00.000Z";
    expect(planDue(day(), over)).toBe("settle");
    const input = {
      userId: "user-1",
      terms: {
        base: {
          schedule,
          tasksPerHour: 1,
          deadline: "2027-03-01",
          goal: null,
          playbook: { slug: "x", version: 1 },
          blockMode: "blacklist" as const,
          blacklist: [],
          whitelist: [],
          budgetMin: 60,
          extra: {},
        },
        changes: [],
      },
      timezone: { base: VN, changes: [] },
      restDays: [],
      settle: {
        day: day(),
        tasks: [],
        ledger: [],
        streak: { current: 4, best: 6 },
        lockdowns: [],
        discipline: [],
        sessions: [],
        unlocks: [],
        appeals: [],
      },
      next: null,
    };
    const { state } = rolloverStep(input, over);
    expect(state.settle.streak).toEqual({ current: 4, best: 6 });
    expect(state.settle.day).toMatchObject({ quota: 0, quotaMet: true, settledAt: over });
    const planned = { ...input, settle: { ...input.settle, day: { ...day(), plannedAt: first } } };
    expect(rolloverStep(planned, over).state.settle.streak.current).toBe(0);
  });
});
