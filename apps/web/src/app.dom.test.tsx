// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser, button, json, see, settle, text, type } from "./dom-harness";
import type { TaskView } from "./lib/api";

vi.mock("./pages/task/photo", () => ({
  preparePhoto: async (file: File) =>
    file.name === "broken.heic" ? null : new Blob(["small"], { type: "image/jpeg" }),
}));

const QUIZ = { type: "quiz", questions: 2, minCorrect: 1, secondsPerQuestion: 45 } as const;
const TEXT = {
  type: "ai_text",
  rubricId: "concept_explanation",
  minWords: 3,
  maxPasteChars: 10,
} as const;
const SESSION = {
  startedAt: "2026-12-07T13:00:00.000Z",
  endsAt: "2026-12-07T14:00:00.000Z",
  code: null as string | null,
};
const SUBMISSION: NonNullable<TaskView["submission"]> = {
  attemptNo: 1,
  verdict: null,
  verifier: null,
  score: null,
  feedback: null,
  reason: null,
  grading: ["ai_text"],
  quiz: "open",
  quizScore: null,
  appeal: null,
};
const newTask = (over: Partial<TaskView> = {}): TaskView => ({
  now: "2026-12-07T13:10:00.000Z",
  id: "t1",
  title: "Explain limits",
  why: "The quiz showed a gap.",
  link: null,
  status: "scheduled",
  attempts: 0,
  isDebt: false,
  instructions: ["Define a limit."],
  acceptance: ["One example."],
  verify: [TEXT, QUIZ],
  timeboxMin: 30,
  blocked: null,
  canAppeal: false,
  replacedBy: null,
  session: null,
  submission: null,
  ...over,
});
const item = (over: object = {}) => ({
  id: "t1",
  title: "Explain limits",
  why: null,
  timeboxMin: 30,
  status: "scheduled",
  isDebt: false,
  debtSince: null,
  attempts: 0,
  blocked: null,
  closed: false,
  ...over,
});

let page: ReturnType<typeof browser>;
let task: TaskView;
let board: Record<string, unknown> | null;
/** Answers that differ from the default, by "METHOD /path". */
let answers: Record<string, (body: unknown) => Response | Promise<Response>>;
let calls: { request: string; body: unknown }[];
let uploads: Blob[];
const count = (request: string) => calls.filter((c) => c.request === request).length;
const bodies = (request: string) => calls.filter((c) => c.request === request).map((c) => c.body);
const question = (index: number, secondsLeft = 45) =>
  json({
    finished: false,
    index,
    total: 2,
    question: `Question number ${index}?`,
    options: ["one", "two", "three", "four"],
    secondsLeft,
  });
const change = (over: Partial<TaskView>) => {
  task = { ...task, ...over };
  return json({ task });
};

async function api(url: string, init?: RequestInit): Promise<Response> {
  await new Promise((r) => setTimeout(r, 1));
  const request = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
  const body: unknown = init?.body === undefined ? null : JSON.parse(String(init.body));
  calls.push({ request, body });
  const own = answers[request];
  if (own) return own(body);
  switch (request) {
    case "GET /me":
      return json({
        profile: {
          displayName: null,
          timezone: "Asia/Ho_Chi_Minh",
          ageConfirmed: true,
          locale: "en",
        },
        ready: true,
        hasActiveContract: true,
        onboarding: null,
      });
    case "GET /me/state":
      return json({ board });
    case "GET /tasks/t1":
      return json({ task });
    case "POST /tasks/t1/start":
      return change({ status: "active", session: SESSION });
    case "POST /tasks/t1/submit":
      return change({
        status: "submitted",
        attempts: task.attempts + 1,
        session: null,
        submission: { ...SUBMISSION, attemptNo: task.attempts + 1 },
      });
    case "POST /tasks/t1/grade":
      return task.submission === null
        ? json({ task })
        : change({ submission: { ...task.submission, grading: [] } });
    case "POST /tasks/t1/upload":
      return json({ path: `u/t1/${count(request)}.jpg`, token: "tok" });
  }
  return json({ error: "NOT_FOUND" }, 404);
}
const storage = {
  from: () => ({
    uploadToSignedUrl: async (_path: string, _token: string, blob: Blob) => {
      uploads.push(blob);
      return { error: null };
    },
  }),
};
const editor = () => document.getElementById("work-text") as HTMLTextAreaElement;
/** Pastes as the browser does: the event first, the change only if nobody stopped it. */
function paste(value: string) {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { getData: () => value } });
  if (editor().dispatchEvent(event)) type("work-text", editor().value + value);
}
/** Makes the waits of one length short; every other timer stays as it is. */
function hurry(delay: number) {
  const real = globalThis.setInterval;
  const spy = vi.spyOn(globalThis, "setInterval");
  spy.mockImplementation(((run: () => void, ms?: number) =>
    real(run, ms === delay ? 40 : ms)) as typeof setInterval);
}
const choose = (option: number) =>
  document.querySelectorAll<HTMLInputElement>('input[type="radio"]')[option]?.click();
const enabled = (name: string) =>
  vi.waitFor(() => expect(button(name).disabled).toBe(false), { timeout: 2000 });

beforeEach(() => {
  localStorage.clear();
  task = newTask();
  board = {
    now: "2026-12-07T13:10:00.000Z",
    date: "2026-12-07",
    tz: "Asia/Ho_Chi_Minh",
    startsAt: "2026-12-06T17:00:00.000Z",
    windows: [{ start: "20:00", end: "22:00" }],
    quota: 2,
    done: 0,
    debts: 0,
    threshold: 6,
    streak: { current: 3, best: 8 },
    planned: true,
    next: "t1",
    inSession: null,
    tasks: [item()],
  };
  answers = {};
  calls = [];
  uploads = [];
  page = browser(api, storage);
});
afterEach(() => {
  page.close();
  vi.restoreAllMocks();
});

describe("the board", () => {
  it("BOARD-01: debts, today's tasks and closed ones, with one clear next step", async () => {
    board = {
      ...board,
      debts: 1,
      next: "d1",
      tasks: [
        item({ id: "d1", title: "Old debt", isDebt: true, debtSince: "2026-12-05" }),
        item({ blocked: "DEBT_FIRST" }),
        item({ id: "t2", title: "Appealed", blocked: "APPEAL_PENDING" }),
        item({ id: "t3", title: "Done one", status: "passed", closed: true }),
      ],
    };
    page.open("/app");
    await see("Old debt");
    expect(text()).toContain("Debt: 1. At 6 the kitchen closes.");
    expect(text()).toContain("In debt since Saturday, 12/5/2026");
    expect(text().match(/Pay all of it before this order/g)).toHaveLength(1);
    expect(text()).toContain("The appeal has no result yet.");
    const links = [...document.querySelectorAll("li a")].map((a) => a.textContent);
    expect(links).toEqual(["Next", "Open", "Open", "Open"]);
  });

  it("BOARD-06: planning is not the same as nothing to do", async () => {
    board = { ...board, planned: false, next: null, tasks: [] };
    page.open("/app");
    await see("Orders for today are being written");
    board = { ...board, planned: true };
    await page.queries.invalidateQueries({ queryKey: ["board"] });
    await see("No orders.");
  });

  it("BOARD-06: says when the first day starts, also when its tasks are ready", async () => {
    board = { ...board, now: "2026-12-06T10:00:00.000Z" };
    page.open("/app");
    await see("The first shift starts on Monday, 12/7/2026.");
    expect(text()).toContain("Explain limits");
  });

  it("says so when the contract ended meanwhile", async () => {
    page.open("/app");
    await see("Explain limits");
    board = null;
    await page.queries.invalidateQueries({ queryKey: ["board"] });
    await see("There is no active contract.");
  });
});

describe("working on a task", () => {
  it("goes from the board to a pass, and asks for the grade once", async () => {
    page.open("/app");
    await see("Explain limits");
    [...document.querySelectorAll("a")].find((a) => a.textContent === "Next")?.click();
    await see("The quiz showed a gap.");
    button("Start").click();
    await see("The session closes in");
    type("work-text", "limits are values");
    await see("3/3 words");
    button("Hand in").click();
    await see("Start the quiz");
    expect(bodies("POST /tasks/t1/submit")).toEqual([
      { text: "limits are values", pastedChars: 0 },
    ]);
    await see("The work is graded.");

    answers["POST /tasks/t1/quiz"] = (body) => {
      const { answer } = body as { answer: { question: number } | null };
      if (answer?.question !== 1) return question(answer === null ? 0 : 1);
      change({
        status: "passed",
        submission: {
          ...SUBMISSION,
          verdict: "pass",
          grading: [],
          quiz: "none",
          score: 81.6,
          quizScore: { correct: 2, total: 2 },
        },
      });
      return json({ finished: true, correct: 2, total: 2, passed: true });
    };
    button("Start the quiz").click();
    await see("Question number 0?");
    choose(2);
    await enabled("Answer");
    button("Answer").click();
    await see("Question number 1?");
    choose(0);
    await enabled("Answer");
    button("Answer").click();
    await see("Cooked.");
    expect(text()).toContain("Score: 82/100.");
    expect(bodies("POST /tasks/t1/quiz")).toEqual([
      { answer: null },
      { answer: { question: 0, option: 2 } },
      { answer: { question: 1, option: 0 } },
    ]);
    expect(count("POST /tasks/t1/grade")).toBe(1);
    // The draft is of no more use.
    expect(localStorage.getItem("draft:t1")).toBeNull();
  });

  it("keeps the text through a failed request and a reload", async () => {
    task = newTask({ status: "active", session: SESSION });
    answers["POST /tasks/t1/submit"] = () => json({ error: "UNKNOWN" }, 500);
    page.open("/app/tasks/t1");
    await see("The session closes in");
    type("work-text", "five hundred words");
    await see("3/3 words");
    button("Hand in").click();
    await see("Something went wrong");
    expect(editor().value).toBe("five hundred words");
    page.close();
    page = browser(api, storage);
    page.open("/app/tasks/t1");
    await see("The session closes in");
    expect(editor().value).toBe("five hundred words");
  });

  it("VER-03: counts and blocks pasted text, but not text moved inside the editor", async () => {
    task = newTask({ status: "active", session: SESSION });
    page.open("/app/tasks/t1");
    await see("The session closes in");
    paste("12345678");
    await see("Pasted so far: 8.");
    paste("abc");
    await see("A paste of 3 characters was blocked.");
    expect(editor().value).toBe("12345678");
    type("work-text", "12345678 a long sentence of my own");
    editor().setSelectionRange(9, 34);
    editor().dispatchEvent(new Event("copy", { bubbles: true }));
    paste("a long sentence of my own");
    await vi.waitFor(() => expect(editor().value).toHaveLength(59));
    expect(text()).toContain("Pasted so far: 8.");
    type("work-text", "");
    await see("Pasted so far: 0.");
  });

  it("VER-03: dropped text counts like pasted text", async () => {
    task = newTask({ status: "active", session: SESSION });
    page.open("/app/tasks/t1");
    await see("The session closes in");
    const drop = (value: string) => {
      const event = new Event("drop", { bubbles: true, cancelable: true });
      Object.assign(event, { dataTransfer: { getData: () => value } });
      return editor().dispatchEvent(event);
    };
    expect(drop("ten chars.")).toBe(true);
    expect(drop("eleven char")).toBe(false);
    await see("A paste of 11 characters was blocked.");
  });

  it("asks for the grade once, then waits for the one the server writes", async () => {
    hurry(5000);
    task = newTask({
      status: "submitted",
      attempts: 1,
      submission: { ...SUBMISSION, quiz: "done" },
    });
    // The AI is down, so nothing is graded yet.
    answers["POST /tasks/t1/grade"] = () => json({ task });
    page.open("/app/tasks/t1");
    await see("The AI is grading.");
    await settle();
    expect(count("GET /tasks/t1")).toBeGreaterThan(3);
    expect(count("POST /tasks/t1/grade")).toBe(1);
    change({ status: "passed", submission: { ...SUBMISSION, verdict: "pass", quiz: "none" } });
    await see("Cooked.");
  });

  it("VER-10: LeetCode is down, so an explanation can be handed in instead", async () => {
    task = newTask({ status: "active", session: SESSION, verify: [{ type: "leetcode_ac" }, QUIZ] });
    answers["POST /tasks/t1/submit"] = () => json({ error: "LEETCODE_DOWN" }, 503);
    page.open("/app/tasks/t1");
    await see("Come back to hand in");
    expect(editor()).toBeNull();
    button("Hand in").click();
    await vi.waitFor(() => expect(editor()).not.toBeNull());
    expect(bodies("POST /tasks/t1/submit")).toEqual([{}]);
    type("work-text", "two pointers");
    await enabled("Hand in");
    button("Hand in").click();
    await vi.waitFor(() => expect(count("POST /tasks/t1/submit")).toBe(2));
    expect(bodies("POST /tasks/t1/submit")[1]).toEqual({ text: "two pointers", pastedChars: 0 });
  });

  it("VER-04: shows the code, sends the small photo once, also when handing in fails", async () => {
    task = newTask({
      status: "active",
      session: { ...SESSION, code: "K7QF" },
      verify: [{ type: "ai_image", rubricId: "handwritten_solution", requireSessionCode: true }],
    });
    URL.createObjectURL = () => "blob:x";
    URL.revokeObjectURL = () => {};
    answers["POST /tasks/t1/submit"] = () => json({ error: "TRY_AGAIN" }, 503);
    page.open("/app/tasks/t1");
    await see("Write the code K7QF");
    expect(button("Hand in").disabled).toBe(true);
    const pick = (name: string) => {
      const field = document.getElementById("work-photo") as HTMLInputElement;
      Object.defineProperty(field, "files", { value: [new File(["x"], name)], configurable: true });
      field.dispatchEvent(new Event("change", { bubbles: true }));
    };
    pick("broken.heic");
    await see("This photo cannot be opened.");
    expect(button("Hand in").disabled).toBe(true);
    pick("page.jpg");
    await enabled("Hand in");
    for (const times of [1, 2]) {
      button("Hand in").click();
      await vi.waitFor(() => expect(count("POST /tasks/t1/submit")).toBe(times));
      await enabled("Hand in");
    }
    expect(uploads).toHaveLength(1);
    expect(bodies("POST /tasks/t1/upload")).toEqual([{ type: "image/jpeg" }]);
    expect(bodies("POST /tasks/t1/submit")[1]).toEqual({ imagePath: "u/t1/1.jpg" });
  });

  it("follows what another tab did", async () => {
    task = newTask({ status: "active", session: SESSION });
    page.open("/app/tasks/t1");
    await see("The session closes in");
    change({ status: "submitted", session: null, submission: { ...SUBMISSION, grading: [] } });
    await page.queries.invalidateQueries({ queryKey: ["task", "t1"] });
    await see("Start the quiz");
    expect(editor()).toBeNull();
  });

  it("BOARD-03: says why it cannot start instead of offering it", async () => {
    task = newTask({ blocked: "DEBT_FIRST" });
    page.open("/app/tasks/t1");
    await see("There is debt.");
    expect(() => button("Start")).toThrow();
  });

  it("a task that is not there leads back to the board", async () => {
    page.open("/app/tasks/other");
    await see("There is no such order.");
    expect(count("GET /tasks/other")).toBe(1);
  });
});

describe("the quiz", () => {
  beforeEach(() => {
    task = newTask({
      status: "submitted",
      attempts: 1,
      submission: { ...SUBMISSION, grading: [], quiz: "running" },
    });
  });

  it("VER-06: goes on by itself after a reload, because its clock runs", async () => {
    answers["POST /tasks/t1/quiz"] = () => question(1, 20);
    page.open("/app/tasks/t1");
    await see("Question number 1?");
    await see("0:20");
    expect(bodies("POST /tasks/t1/quiz")).toEqual([{ answer: null }]);
  });

  it("VER-06: when the time is up, the chosen answer goes in by itself", async () => {
    answers["POST /tasks/t1/quiz"] = (body) =>
      (body as { answer: unknown }).answer === null ? question(0, 1) : question(1);
    page.open("/app/tasks/t1");
    await see("Question number 0?");
    choose(3);
    await see("Question number 1?", 4000);
    expect(bodies("POST /tasks/t1/quiz")[1]).toEqual({ answer: { question: 0, option: 3 } });
  });

  it("VER-06: an unanswered question gives way to the next one", async () => {
    hurry(6000);
    let asked = 0;
    // The first look after the time is up may still come too early for the server.
    answers["POST /tasks/t1/quiz"] = () => (++asked < 3 ? question(0, 0) : question(1));
    page.open("/app/tasks/t1");
    await see("Time is up for this question.");
    await see("Question number 1?");
    expect(bodies("POST /tasks/t1/quiz")).toEqual(Array(3).fill({ answer: null }));
  });

  it("VER-06: a question answered in another tab gives way to the open one", async () => {
    let open = 0;
    answers["POST /tasks/t1/quiz"] = (body) =>
      (body as { answer: unknown }).answer === null
        ? question(open)
        : json({ error: "QUESTION_CLOSED" }, 409);
    page.open("/app/tasks/t1");
    await see("Question number 0?");
    open = 1;
    choose(1);
    await enabled("Answer");
    button("Answer").click();
    await see("Question number 1?");
  });

  it("keeps the choice when the answer does not get through", async () => {
    let down = true;
    answers["POST /tasks/t1/quiz"] = (body) => {
      if ((body as { answer: unknown }).answer === null) return question(0);
      return down ? json({ error: "X" }, 500) : question(1);
    };
    page.open("/app/tasks/t1");
    await see("Question number 0?");
    choose(1);
    await enabled("Answer");
    button("Answer").click();
    await see("Something went wrong");
    down = false;
    await enabled("Answer");
    button("Answer").click();
    await see("Question number 1?");
  });
});

describe("the verdict", () => {
  const failed = { ...SUBMISSION, verdict: "fail" as const, verifier: "ai_text", grading: [] };

  it("ATT-01: says what was wrong and leaves the second attempt", async () => {
    task = newTask({
      status: "active",
      attempts: 1,
      canAppeal: true,
      submission: { ...failed, quiz: "none", score: 40, feedback: "No example." },
    });
    page.open("/app/tasks/t1");
    await see("No example.");
    expect(text()).toContain("Attempts left: 1.");
    expect(text()).not.toContain("closed without a submission");
    expect(button("Start again").disabled).toBe(false);
    expect(button("Appeal").disabled).toBe(false);
  });

  it("APL-08: an appeal shows its result; a refused one says why", async () => {
    task = newTask({
      status: "failed",
      attempts: 2,
      canAppeal: true,
      replacedBy: "t9",
      submission: { ...failed, quiz: "none" },
    });
    answers["POST /tasks/t1/appeal"] = () => json({ error: "APPEAL_LIMIT" }, 409);
    page.open("/app/tasks/t1");
    await see("No attempts left.");
    expect(document.querySelector('a[href="/app/tasks/t9"]')).not.toBeNull();
    button("Appeal").click();
    await see("The appeals of these 7 days are used up.");
    answers["POST /tasks/t1/appeal"] = () =>
      change({ canAppeal: false, submission: { ...failed, quiz: "none", appeal: "lost" } });
    await enabled("Appeal");
    button("Appeal").click();
    await see("The appeal was lost.");
  });

  it("APL-08: a pending appeal is graded when the page opens", async () => {
    task = newTask({
      status: "active",
      attempts: 1,
      blocked: "APPEAL_PENDING",
      submission: { ...failed, quiz: "none", appeal: "pending" },
    });
    page.open("/app/tasks/t1");
    await see("The appeal is being graded.");
    await settle();
    expect(count("POST /tasks/t1/grade")).toBe(1);
  });
});

describe("the record", () => {
  it("BOARD-05: shows debts, the log and the record, without a way to delete them", async () => {
    answers["GET /me/record"] = () =>
      json({
        record: {
          tz: "America/New_York",
          streak: { current: 3, best: 8 },
          threshold: 6,
          debts: [{ id: "d1", title: "Old debt", debtSince: "2026-12-05" }],
          ledger: [
            { delta: -1, reason: "paid", at: "2026-12-06T18:00:00.000Z", title: "3Sum" },
            { delta: 1, reason: "unfinished", at: "2026-12-05T17:00:00.000Z", title: "3Sum" },
          ],
          discipline: [{ kind: "bankruptcy", at: "2026-11-20T17:00:00.000Z" }],
        },
      });
    page.open("/app/record");
    await see("Old debt");
    // In the time zone of the contract, whatever the device says.
    expect(text()).toContain("−1Paid: 3Sum12/6/26, 1:00");
    expect(text()).toContain("Kitchen closed over debt");
    const names = [...document.querySelectorAll("button")].map((b) => b.textContent);
    expect(names).toEqual(["Sign out"]);
  });
});
