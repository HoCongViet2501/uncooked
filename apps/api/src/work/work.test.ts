import { AiUnavailableError, type TaskQuizInput } from "@repo/ai";
import { GRADING } from "@repo/config";
import { type CoreEvent, ledgerBalance } from "@repo/core";
import { ExternalApiError } from "@repo/verifiers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { parsePlanning } from "../jobs/contract-state";
import { step3 } from "../test-stubs";
import type { WorkDeps } from "./deps";
import { photo } from "./image.test-data";
import { memoryWorkStore } from "./memory-store";
import { sweepGrading } from "./sweep";

const USER = "00000000-0000-4000-8000-00000000000a";
const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const TZ = "Asia/Ho_Chi_Minh";
const JPEG = photo.jpeg(800, 1000);

const contract = {
  contractId: "c1",
  userId: USER,
  signedAt: "2026-12-01T03:00:00+00:00",
  playbook: { slug: "student-exam", version: 1 },
  goal: { statement: "s", metric: "m", target: "t" },
  level: "intermediate",
  deadline: "2027-03-31",
  tasksPerHour: 1,
  budgetMin: 60,
  blockMode: "blacklist",
  timezone: TZ,
  locale: "vi",
  blocklist: null,
  schedule: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
    id: `w${weekday}`,
    weekday,
    start: "20:00",
    end: "22:00",
  })),
  changes: [],
  timezoneChanges: [],
  restDays: [],
};
/** Monday 2026-12-07 in Vietnam. */
const DAY = {
  date: "2026-12-07",
  tz: TZ,
  startsAt: "2026-12-06T17:00:00+00:00",
  endsAt: "2026-12-07T17:00:00+00:00",
  windows: [],
  quota: 2,
  quotaRef: 2,
  planAfter: null,
  plannedAt: "2026-12-06T17:11:00+00:00",
  settledAt: null,
  quotaMet: null,
  streakAfter: null,
};
const QUIZ = { type: "quiz", questions: 2, minCorrect: 1, secondsPerQuestion: 45 };
const VERIFY = {
  exam_explain: [
    { type: "ai_text", rubricId: "concept_explanation", minWords: 3, maxPasteChars: 40 },
    QUIZ,
  ],
  exam_solve: [
    { type: "ai_image", rubricId: "handwritten_solution", requireSessionCode: true },
    QUIZ,
  ],
  exam_recall: [QUIZ],
  lc_solve: [{ type: "leetcode_ac" }, QUIZ],
  hf_model_try: [{ type: "github_commit", pathGlob: "notes/**", minChangedLines: 10 }, QUIZ],
};
const row = (id: string, taskType: keyof typeof VERIFY, over: object = {}) => ({
  id,
  date: "2026-12-07",
  status: "scheduled",
  isDebt: false,
  debtSince: null,
  originTaskId: null,
  cancelReason: null,
  attempts: 0,
  createdAt: "2026-12-06T17:11:00+00:00",
  passedAt: null,
  allowedDomains: [],
  timeboxMin: 30,
  quizVersion: 0,
  submissions: [],
  taskType,
  candidateId: "two-sum",
  title: `Task ${taskType}`,
  instructions: ["i"],
  acceptance: ["a"],
  verify: VERIFY[taskType],
  startedAt: null,
  sessionCode: null,
  ...over,
});

let now: string;
let events: CoreEvent[];
let memory: ReturnType<typeof memoryWorkStore>;
let deps: WorkDeps;
let app: ReturnType<typeof createApp>;
let textScore: number;
let codeSeen: string | null;
const at = (minutes: number, seconds = 0) =>
  new Date(
    Date.parse("2026-12-07T13:00:00.000Z") + minutes * 60_000 + seconds * 1000,
  ).toISOString();

const questions = (n: number, tag: string) =>
  Array.from({ length: n }, (_, i) => ({
    question: `Câu ${tag} ${i + 1}?`,
    options: ["SECRET-RIGHT", "b", "c", "d"],
    answer: 0,
  }));
const down = async () => {
  throw new AiUnavailableError([]);
};
/** Every model answered HTTP 400. */
const badRequest = async () => {
  throw new AiUnavailableError([{ model: "model-a", reason: "error", status: 400 }]);
};
const filtered = async () => {
  throw new AiUnavailableError([{ model: "model-a", reason: "filtered" }]);
};

function setup(tasks: ReturnType<typeof row>[]) {
  memory = memoryWorkStore({ contract: { ...contract, days: [DAY] }, tasks }, () => now);
  memory.db.connections.set("leetcode", { username: "alice", repo: null });
  memory.db.connections.set("github", { username: "alice", repo: "alice/log" });
  deps = {
    work: memory.store,
    engine: { loadPlanning: async () => null, readPool: async () => [] },
    recentAccepted: vi.fn(async () => []),
    commits: vi.fn(async () => []),
    gradeText: vi.fn(async () => ({
      value: {
        scores: { accuracy: textScore, own_words: textScore, structure: textScore },
        feedback: "Thiếu ví dụ.",
      },
      model: "model-a",
      promptVersion: "grade-text@1",
    })),
    gradeImage: vi.fn(async () => ({
      value: {
        codeSeen,
        scores: { correct_answer: 90, valid_steps: 90, legible: 90 },
        feedback: "Bước 2 thiếu dấu.",
      },
      model: "model-a",
      promptVersion: "grade-image@1",
    })),
    writeTaskQuiz: vi.fn(async ({ count, asked }: TaskQuizInput) => ({
      value: questions(count, `v${asked.length}`),
      model: "model-a",
      promptVersion: "task-quiz@1",
    })),
    random: () => 0.999, // the shuffle keeps the order
    now: () => now,
    emit: (_id, list) => events.push(...list),
    log: () => {},
  };
  app = createApp({
    ...step3,
    tasks: deps,
    allowedOrigin: "http://localhost:5173",
    verifyToken: async (t) => (t === "good" ? USER : t === "other" ? "someone-else" : null),
    store: {
      getProfile: async () => ({
        displayName: null,
        timezone: TZ,
        ageConfirmed: true,
        locale: "vi" as const,
      }),
      saveProfile: async () => {},
      hasActiveContract: async () => true,
    },
    onboarding: {
      getDraft: async () => null,
      startDraft: async () => {
        throw new Error("unused");
      },
      saveGoal: async () => false,
    },
    normalizeGoal: async () => {
      throw new Error("unused");
    },
    now: () => now,
  });
}

// biome-ignore lint/suspicious/noExplicitAny: test helper for JSON bodies
type Json = any;
async function call(path: string, body?: object, token = "good") {
  const res = await app.request(`/tasks/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  // Rule 6: whatever the answer is, the client never gets the key of a quiz.
  expect(text).not.toMatch(/"answers?"|"responses"/);
  return { status: res.status, json: JSON.parse(text) as Json };
}
const task = (id = T1) => memory.db.tasks.find((t) => t.id === id) as Json;
async function takeQuiz(id: string, picks: number[]) {
  let last = await call(`${id}/quiz`, { answer: null });
  for (const [question, option] of picks.entries())
    last = await call(`${id}/quiz`, { answer: { question, option } });
  return last;
}
const TEXT = { text: "Đạo hàm là giới hạn", pastedChars: 0 };
/** Start, hand in a text and let the AI grade it. */
async function handInText(id = T1) {
  await call(`${id}/start`, {});
  await call(`${id}/submit`, TEXT);
  return call(`${id}/grade`, {});
}

beforeEach(() => {
  now = at(0);
  events = [];
  textScore = 90;
  codeSeen = null;
  setup([row(T1, "exam_explain"), row(T2, "exam_recall")]);
});

describe("starting", () => {
  it("SESS-01: starts a task, refuses a second one", async () => {
    const started = await call(`${T1}/start`, {});
    expect(started.json.task).toMatchObject({
      status: "active",
      session: { startedAt: at(0), endsAt: at(60), code: null },
    });
    now = at(1);
    expect(await call(`${T2}/start`, {})).toMatchObject({
      status: 409,
      json: { error: "ANOTHER_TASK_ACTIVE" },
    });
    // The same task again changes nothing.
    const saves = memory.db.saves;
    expect((await call(`${T1}/start`, {})).json.task.session.startedAt).toBe(at(0));
    expect(memory.db.saves).toBe(saves);
  });

  it("DEBT-01: debts come first", async () => {
    setup([
      row(T1, "exam_explain"),
      row(T2, "exam_explain", { date: "2026-12-06", isDebt: true, debtSince: "2026-12-06" }),
    ]);
    expect((await call(`${T1}/start`, {})).json).toEqual({ error: "DEBT_FIRST" });
  });

  it("VER-11: a quiz-only task needs its quiz before it starts", async () => {
    deps.writeTaskQuiz = down;
    expect(await call(`${T2}/start`, {})).toMatchObject({
      status: 503,
      json: { error: "QUIZ_NOT_READY" },
    });
    expect(task(T2).status).toBe("scheduled");
  });

  it("VER-11: no quiz is written for a start that is refused anyway", async () => {
    await call(`${T1}/start`, {});
    await call(`${T2}/start`, {});
    expect(deps.writeTaskQuiz).not.toHaveBeenCalled();
  });

  it("VER-14: many starts at once write one quiz", async () => {
    const all = await Promise.all(Array.from({ length: 5 }, () => call(`${T2}/start`, {})));
    expect(deps.writeTaskQuiz).toHaveBeenCalledTimes(1);
    expect(all.filter((r) => r.status === 200)).toHaveLength(1);
    expect(all.filter((r) => r.json.error === "QUIZ_NOT_READY")).toHaveLength(4);
    expect((await call(`${T2}/start`, {})).status).toBe(200);
  });

  it("VER-13: failing on purpose does not go on forever", async () => {
    let id = T1;
    for (let n = 0; n < 30; n++) {
      expect((await handInText(id)).status).toBe(200);
      await takeQuiz(id, [1, 1]);
      id = memory.db.tasks.find((t) => t.originTaskId === id)?.id ?? id;
    }
    expect(await call(`${id}/start`, {})).toMatchObject({
      status: 409,
      json: { error: "ATTEMPT_LIMIT" },
    });
  });

  it("SESS-05: after a voided session the evidence counts from the new start", async () => {
    setup([row(T1, "exam_explain", { startedAt: at(-60) })]);
    await call(`${T1}/start`, {});
    expect(task().startedAt).toBe(at(0));
  });

  it("someone else's task does not exist", async () => {
    expect((await call(`${T1}/start`, {}, "other")).status).toBe(409); // no contract
    expect((await call("33333333-3333-4333-8333-333333333333/start", {})).status).toBe(404);
    expect((await call("not-a-uuid/start", {})).status).toBe(404);
    expect((await call("not-a-uuid")).status).toBe(404);
    expect((await call(T1, undefined, "bad")).status).toBe(401);
  });

  it("another writer in between: core decides again on the new state", async () => {
    memory.db.beforeSave = () => {
      memory.db.revision += 1;
      Object.assign(task(), { status: "cancelled", cancelReason: "sick" });
    };
    expect((await call(`${T1}/start`, {})).json).toEqual({ error: "NOT_STARTABLE" });
    expect(memory.db.sessions).toEqual([]);
  });
});

describe("what the page sees", () => {
  it("BOARD-06: the server's time comes along, because the user's clock may be wrong", async () => {
    await call(`${T1}/start`, {});
    now = at(10);
    expect((await call(T1)).json.task).toMatchObject({ now: at(10), session: { endsAt: at(60) } });
  });

  it("VER-06: a quiz that began is running, and its score shows after the verdict", async () => {
    textScore = 90;
    await handInText();
    const quiz = async () => (await call(T1)).json.task.submission;
    expect(await quiz()).toMatchObject({ quiz: "open", quizScore: null });
    await call(`${T1}/quiz`, { answer: null });
    expect(await quiz()).toMatchObject({ quiz: "running", quizScore: null });
    await call(`${T1}/quiz`, { answer: { question: 0, option: 0 } });
    // Between two questions no clock runs, but the quiz did begin.
    expect(await quiz()).toMatchObject({ quiz: "running" });
    await call(`${T1}/quiz`, { answer: { question: 1, option: 1 } });
    expect(await quiz()).toMatchObject({
      verdict: "pass",
      quiz: "none",
      quizScore: { correct: 1, total: 2 },
    });
  });
});

describe("evidence", () => {
  it("VER-03: a short or pasted text costs no attempt", async () => {
    await call(`${T1}/start`, {});
    for (const [body, error] of [
      [{ text: "hai từ", pastedChars: 0 }, "TEXT_TOO_SHORT"],
      [{ text: "đủ ba từ", pastedChars: 41 }, "TEXT_PASTED"],
      [{}, "TEXT_TOO_SHORT"],
    ] as const)
      expect(await call(`${T1}/submit`, body)).toMatchObject({ status: 422, json: { error } });
    expect(task()).toMatchObject({ status: "active", attempts: 0 });
  });

  it("SESS-12: only from inside a running session", async () => {
    expect((await call(`${T1}/submit`, TEXT)).json).toEqual({ error: "NOT_IN_SESSION" });
    await call(`${T1}/start`, {});
    now = at(60);
    expect((await call(`${T1}/submit`, TEXT)).json).toEqual({ error: "NOT_IN_SESSION" });
  });

  it("a double click hands in once", async () => {
    await call(`${T1}/start`, {});
    const both = await Promise.all([call(`${T1}/submit`, TEXT), call(`${T1}/submit`, TEXT)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(task().attempts).toBe(1);
  });

  it("VER-01: LeetCode counts from the first start of the task", async () => {
    setup([row(T1, "lc_solve")]);
    await call(`${T1}/start`, {});
    now = at(20);
    deps.recentAccepted = async () => [{ slug: "two-sum", at: at(-5) }];
    expect((await call(`${T1}/submit`, {})).json).toEqual({ error: "NOT_ACCEPTED_YET" });
    now = at(21);
    deps.recentAccepted = async () => [{ slug: "two-sum", at: at(10) }];
    expect((await call(`${T1}/submit`, {})).json.task.status).toBe("submitted");
  });

  it("VER-10: without LeetCode an explanation takes its place", async () => {
    setup([row(T1, "lc_solve")]);
    await call(`${T1}/start`, {});
    deps.recentAccepted = async () => {
      throw new ExternalApiError("leetcode", "HTTP 403");
    };
    expect(await call(`${T1}/submit`, {})).toMatchObject({
      status: 503,
      json: { error: "LEETCODE_DOWN" },
    });
    now = at(1);
    expect((await call(`${T1}/submit`, TEXT)).json).toEqual({ error: "TEXT_TOO_SHORT" });
    now = at(2);
    const text = "bảng băm ".repeat(40);
    const { json } = await call(`${T1}/submit`, { text, pastedChars: 0 });
    expect(json.task.submission.grading).toEqual(["ai_text"]);
    expect(memory.db.submissions[0]?.verify.map((m) => m.type)).toEqual(["ai_text", "quiz"]);
  });

  it("VER-02: commits under the path count, and the quiz is about them", async () => {
    setup([row(T1, "hf_model_try")]);
    await call(`${T1}/start`, {});
    now = at(30);
    const file = (path: string, added: number) => ({ path, added, patch: `+${path}` });
    deps.commits = vi.fn(async () => [
      { sha: "a", files: [file("README.md", 50), file("notes/x.md", 9)] },
    ]);
    expect((await call(`${T1}/submit`, {})).json).toEqual({ error: "COMMIT_NOT_FOUND" });
    now = at(31);
    deps.commits = vi.fn(async () => [{ sha: "a", files: [file("notes/x.md", 10)] }]);
    expect((await call(`${T1}/submit`, {})).status).toBe(200);
    expect(deps.commits).toHaveBeenCalledWith({
      repo: "alice/log",
      author: "alice",
      since: at(0),
      until: at(31),
      pathGlob: "notes/**",
    });
    await call(`${T1}/grade`, {});
    const [input] = vi.mocked(deps.writeTaskQuiz).mock.calls[0] ?? [];
    expect(input?.work).toContain("+notes/x.md");
  });

  it("VER-04: only a real photo from this task's own folder is taken", async () => {
    setup([row(T1, "exam_solve"), row(T2, "exam_solve")]);
    expect((await call(`${T1}/upload`, { type: "image/jpeg" })).status).toBe(409);
    await call(`${T1}/start`, {});
    expect((await call(`${T1}/upload`, { type: "image/svg+xml" })).status).toBe(400);
    const { path } = (await call(`${T1}/upload`, { type: "image/jpeg" })).json;
    expect(path).toMatch(new RegExp(`^${USER}/${T1}/[0-9a-f-]{36}\\.jpg$`));
    const file = path.split("/").at(-1);
    const refused = async (imagePath: string) =>
      (await call(`${T1}/submit`, { imagePath })).json.error;
    expect(await refused(path)).toBe("IMAGE_REQUIRED"); // nothing uploaded yet
    for (const other of [`${USER}/${T2}/${file}`, `x/${T1}/${file}`, `${USER}/${T1}/../${file}`]) {
      memory.db.images.set(other, JPEG);
      expect(await refused(other)).toBe("IMAGE_REQUIRED");
    }
    memory.db.images.set(path, new TextEncoder().encode("<svg onload=alert(1)>"));
    expect(await refused(path)).toBe("IMAGE_REQUIRED");
    memory.db.images.set(path, JPEG);
    expect((await call(`${T1}/submit`, { imagePath: path })).json.task.status).toBe("submitted");
  });

  it("VER-04: a photo over the size limit is refused", async () => {
    setup([row(T1, "exam_solve")]);
    await call(`${T1}/start`, {});
    const { path } = (await call(`${T1}/upload`, { type: "image/jpeg" })).json;
    memory.db.images.set(path, photo.jpeg(800, 1000, 300 * 1024));
    expect((await call(`${T1}/submit`, { imagePath: path })).json.error).toBe("IMAGE_REQUIRED");
  });

  it("VER-14: ten upload addresses per task", async () => {
    setup([row(T1, "exam_solve")]);
    await call(`${T1}/start`, {});
    for (let i = 0; i < 10; i++) {
      const { path } = (await call(`${T1}/upload`, { type: "image/png" })).json;
      memory.db.images.set(path, JPEG);
    }
    expect(await call(`${T1}/upload`, { type: "image/png" })).toMatchObject({
      status: 409,
      json: { error: "UPLOAD_LIMIT" },
    });
  });

  it("VER-14: LeetCode is asked once in 20 seconds, whatever the user clicks", async () => {
    setup([row(T1, "lc_solve")]);
    await call(`${T1}/start`, {});
    const both = await Promise.all([call(`${T1}/submit`, {}), call(`${T1}/submit`, {})]);
    expect(both.map((r) => r.json.error).sort()).toEqual(["NOT_ACCEPTED_YET", "TOO_SOON"]);
    expect(both.map((r) => r.status).sort()).toEqual([422, 429]);
    now = at(0, 19);
    expect((await call(`${T1}/submit`, {})).json.error).toBe("TOO_SOON");
    now = at(0, 20);
    expect((await call(`${T1}/submit`, {})).json.error).toBe("NOT_ACCEPTED_YET");
    expect(deps.recentAccepted).toHaveBeenCalledTimes(2);
  });

  it("VER-02: a commit counts for one task, but again for its second attempt", async () => {
    setup([row(T1, "hf_model_try"), row(T2, "hf_model_try")]);
    deps.commits = async () => [
      { sha: "a", files: [{ path: "notes/x.md", added: 20, patch: "+x" }] },
    ];
    for (const minute of [1, 5]) {
      now = at(minute);
      await call(`${T1}/start`, {});
      expect((await call(`${T1}/submit`, {})).status).toBe(200);
      await call(`${T1}/grade`, {});
      await takeQuiz(T1, minute === 1 ? [1, 1] : [0, 0]);
    }
    expect(task().status).toBe("passed");
    now = at(10);
    await call(`${T2}/start`, {});
    expect((await call(`${T2}/submit`, {})).json).toEqual({ error: "COMMIT_NOT_FOUND" });
  });

  it("another session has another code: a photo of the old one is not taken over", async () => {
    setup([row(T1, "exam_solve")]);
    await call(`${T1}/start`, {});
    const { path } = (await call(`${T1}/upload`, { type: "image/jpeg" })).json;
    memory.db.images.set(path, JPEG);
    memory.db.beforeSave = () => {
      memory.db.revision += 1;
      task().sessionCode = "OTHER";
    };
    expect((await call(`${T1}/submit`, { imagePath: path })).json.error).toBe("NOT_IN_SESSION");
    expect(task().attempts).toBe(0);
  });
});

describe("grading", () => {
  it("VER-09: passes when the AI and the quiz pass; the grade stays hidden until then", async () => {
    const graded = await handInText();
    expect(graded.json.task).toMatchObject({
      status: "submitted",
      submission: { verdict: null, score: null, feedback: null, grading: [], quiz: "open" },
    });
    expect((await takeQuiz(T1, [0, 0])).json).toEqual({
      finished: true,
      correct: 2,
      total: 2,
      passed: true,
    });
    expect((await call(T1)).json.task).toMatchObject({
      status: "passed",
      submission: { verdict: "pass", score: 90, feedback: "Thiếu ví dụ." },
    });
  });

  it("VER-04: the wrong code in the photo fails, whatever the work is worth", async () => {
    for (const [seen, verdict] of [
      ["XXXX", "fail"],
      ["9999", "pass"],
    ] as const) {
      setup([row(T1, "exam_solve")]);
      codeSeen = seen;
      const started = await call(`${T1}/start`, {});
      expect(started.json.task.session.code).toBe("9999");
      const { path } = (await call(`${T1}/upload`, { type: "image/jpeg" })).json;
      memory.db.images.set(path, JPEG);
      await call(`${T1}/submit`, { imagePath: path });
      await call(`${T1}/grade`, {});
      await takeQuiz(T1, [0, 0]);
      const { submission } = (await call(T1)).json.task;
      expect(submission).toMatchObject({
        verdict,
        reason: verdict === "fail" ? "SESSION_CODE" : null,
      });
      // The grader is not told what to look for.
      expect(JSON.stringify(vi.mocked(deps.gradeImage).mock.calls)).not.toContain("9999");
    }
  });

  it("ATT-03: a retry has new questions and keeps the first start", async () => {
    await handInText();
    await takeQuiz(T1, [1, 1]);
    expect(task()).toMatchObject({ status: "active", attempts: 1 });
    now = at(5);
    await handInText();
    const [input] = vi.mocked(deps.writeTaskQuiz).mock.calls[1] ?? [];
    expect(input?.asked).toEqual(["Câu v0 1?", "Câu v0 2?"]);
    expect(task().startedAt).toBe(at(0));
  });

  it("VER-12: a second failure hands out a replacement as a debt", async () => {
    for (let i = 0; i < 2; i++) {
      await handInText();
      await takeQuiz(T1, [1, 1]);
    }
    expect(task().status).toBe("failed");
    const variant = memory.db.tasks.find((t) => t.originTaskId === T1);
    expect(variant).toMatchObject({
      taskType: "exam_explain",
      isDebt: true,
      debtSince: "2026-12-07",
      title: "Task exam_explain",
      verify: VERIFY.exam_explain,
    });
    expect(ledgerBalance(memory.db.ledger)).toBe(1); // DEBT-08
  });

  it("VER-12: the replacement uses the next candidate", async () => {
    setup([row(T1, "exam_explain", { candidateId: "m:1", attempts: 1 })]);
    const chapter = (n: number) => ({
      id: `m:${n}`,
      title: `Chương ${n}`,
      topics: [],
      pages: null,
    });
    deps.engine = {
      readPool: async () => [],
      loadPlanning: async () =>
        parsePlanning({
          ...contract,
          revision: 0,
          day: DAY,
          firstDay: "2026-12-02",
          weakAreas: [],
          roadmap: [],
          history: [],
          materials: [
            {
              id: "m",
              title: "Sách",
              domains: [],
              outline: { chapters: [chapter(1), chapter(2)] },
            },
          ],
        }),
    };
    await handInText();
    await takeQuiz(T1, [1, 1]);
    const variant = memory.db.tasks.find((t) => t.originTaskId === T1);
    expect(variant).toMatchObject({ candidateId: "m:2", taskType: "exam_explain" });
    expect(variant?.title).toContain("Chương 2");
  });

  it("one run at a time grades a submission", async () => {
    await call(`${T1}/start`, {});
    await call(`${T1}/submit`, TEXT);
    await Promise.all([call(`${T1}/grade`, {}), call(`${T1}/grade`, {}), sweepGrading(deps)]);
    expect(deps.gradeText).toHaveBeenCalledTimes(1);
    expect(deps.writeTaskQuiz).toHaveBeenCalledTimes(1);
  });

  it("VER-08: without AI the cron tries again, then the other verifiers decide", async () => {
    deps.gradeText = vi.fn(down);
    await handInText();
    expect((await call(T1)).json.task.submission).toMatchObject({
      grading: ["ai_text"],
      quiz: "open",
    });
    await takeQuiz(T1, [0, 0]);
    now = at(5);
    await sweepGrading(deps);
    expect(deps.gradeText).toHaveBeenCalledTimes(2);
    expect(task().status).toBe("submitted");
    now = at(10);
    await sweepGrading(deps);
    expect(task().status).toBe("passed");
  });

  it("VER-08: nothing works at all: the user loses nothing", async () => {
    deps.gradeText = down;
    deps.writeTaskQuiz = down;
    await handInText();
    expect((await call(`${T1}/quiz`, { answer: null })).json).toEqual({ error: "QUIZ_NOT_READY" });
    now = at(12);
    await sweepGrading(deps);
    expect(task().status).toBe("passed");
  });

  it("VER-08: a run that died is not repeated: past ten minutes it is closed without AI", async () => {
    await call(`${T1}/start`, {});
    await call(`${T1}/submit`, TEXT);
    // The cron took it, and the Worker was stopped before it could store anything.
    Object.assign(memory.db.submissions[0] ?? {}, { tries: 1, gradeAfter: at(3) });
    now = at(10);
    await sweepGrading(deps);
    expect(deps.gradeText).not.toHaveBeenCalled();
    expect(deps.writeTaskQuiz).not.toHaveBeenCalled();
    expect(task().status).toBe("passed");
  });

  it("VER-08: requests the user cut off are no reason to skip the grading", async () => {
    await call(`${T1}/start`, {});
    await call(`${T1}/submit`, TEXT);
    const grade = deps.gradeText;
    deps.gradeText = () => new Promise(() => {}); // never comes back
    void call(`${T1}/grade`, {});
    await new Promise((done) => setTimeout(done, 5));
    deps.gradeText = grade;
    textScore = 10;
    now = at(11);
    await sweepGrading(deps);
    expect(memory.db.submissions[0]?.results.ai_text?.result).toBe("fail");
  });

  it("VER-08: a photo no model can open fails, if the AI works at all", async () => {
    for (const [writeTaskQuiz, status] of [
      [deps.writeTaskQuiz, "active"],
      [down, "passed"],
    ] as const) {
      setup([row(T1, "exam_solve")]);
      deps.gradeImage = badRequest;
      deps.writeTaskQuiz = writeTaskQuiz;
      now = at(0);
      await call(`${T1}/start`, {});
      const { path } = (await call(`${T1}/upload`, { type: "image/jpeg" })).json;
      memory.db.images.set(path, JPEG);
      await call(`${T1}/submit`, { imagePath: path });
      await call(`${T1}/grade`, {});
      if (status === "active") await takeQuiz(T1, [0, 0]);
      for (const minute of [5, 11]) {
        now = at(minute);
        await sweepGrading(deps);
      }
      expect(task().status).toBe(status);
      if (status === "active")
        expect((await call(T1)).json.task.submission).toMatchObject({
          verdict: "fail",
          verifier: "ai_image",
          reason: "UNREADABLE",
        });
    }
  });

  it("VER-08: a text that trips a filter fails; its quiz is about the task instead", async () => {
    deps.gradeText = filtered;
    const write = deps.writeTaskQuiz;
    deps.writeTaskQuiz = vi.fn(async (input: TaskQuizInput) =>
      input.work === null ? write(input) : filtered(),
    );
    await handInText();
    await takeQuiz(T1, [0, 0]);
    expect((await call(T1)).json.task.submission).toMatchObject({
      verdict: "fail",
      reason: "UNREADABLE",
    });
  });

  it("VER-07: the quiz of an essay is written from the essay", async () => {
    await handInText();
    const [input] = vi.mocked(deps.writeTaskQuiz).mock.calls[0] ?? [];
    expect(input?.work).toBe(TEXT.text);
  });

  it("the cron goes on when one item breaks", async () => {
    setup([row(T1, "exam_explain"), row(T2, "exam_explain")]);
    for (const id of [T1, T2]) {
      await call(`${id}/start`, {});
      await call(`${id}/submit`, TEXT);
    }
    now = at(2);
    const load = memory.store.loadSubmission;
    deps.work.loadSubmission = async (user, id, n) => {
      if (id === T1) throw new Error("storage");
      return load(user, id, n);
    };
    await sweepGrading(deps);
    expect(memory.db.submissions[1]?.results.ai_text?.result).toBe("pass");
  });

  it("VER-08: in an outage the cron closes what is overdue first, and asks the AI for little", async () => {
    const id = (n: number) => `44444444-4444-4444-8444-${String(n).padStart(12, "0")}`;
    const tasks = Array.from({ length: 8 }, (_, i) => row(id(i), "exam_explain"));
    setup(tasks);
    for (const t of tasks) {
      await call(`${t.id}/start`, {});
      await call(`${t.id}/submit`, TEXT);
    }
    deps.gradeText = vi.fn(down);
    deps.writeTaskQuiz = vi.fn(down);
    for (const s of memory.db.submissions.slice(3)) s.tries = 1;
    now = at(12);
    await sweepGrading(deps);
    expect(tasks.filter((t) => (task(t.id) as Json).status === "passed")).toHaveLength(
      GRADING.SWEEP_CLOSING + GRADING.SWEEP_AI_BESIDE_CLOSING,
    );
    expect(deps.gradeText).toHaveBeenCalledTimes(1);
    expect(deps.writeTaskQuiz).not.toHaveBeenCalled(); // the AI was just found to be down
  });

  it("DEBT-03: an old debt is still there after it was paid", async () => {
    const debt = { date: "2026-12-01", isDebt: true, debtSince: "2026-12-01" };
    setup([row(T1, "exam_explain", debt)]);
    await handInText();
    await takeQuiz(T1, [0, 0]);
    expect(await call(T1)).toMatchObject({ status: 200, json: { task: { status: "passed" } } });
  });

  it("DEBT-04: a verdict just after midnight, before the next day exists", async () => {
    now = "2026-12-07T16:50:00.000Z";
    task().attempts = 1;
    await call(`${T1}/start`, {});
    now = "2026-12-07T16:59:00.000Z";
    await call(`${T1}/submit`, TEXT);
    await call(`${T1}/grade`, {});
    now = "2026-12-07T17:02:00.000Z";
    await takeQuiz(T1, [1, 1]);
    expect(task().status).toBe("failed");
    const variant = memory.db.tasks.find((t) => t.originTaskId === T1);
    expect(variant?.date).toBe("2026-12-08");
  });
});

describe("quiz", () => {
  beforeEach(async () => {
    await handInText();
  });

  it("VER-06: shows one question at a time and keeps the clock", async () => {
    const first = await call(`${T1}/quiz`, { answer: null });
    expect(first.json).toEqual({
      finished: false,
      index: 0,
      total: 2,
      question: "Câu v0 1?",
      options: ["SECRET-RIGHT", "b", "c", "d"],
      secondsLeft: 45,
    });
    now = at(0, 30);
    expect((await call(`${T1}/quiz`, { answer: null })).json.secondsLeft).toBe(15);
    now = at(0, 60);
    const next = await call(`${T1}/quiz`, { answer: { question: 0, option: 0 } });
    expect(next.json).toMatchObject({ index: 1, secondsLeft: 45 });
    expect(memory.db.quizzes[0]?.responses).toEqual([null]); // too late
  });

  it("VER-06: two tabs cannot both answer", async () => {
    await call(`${T1}/quiz`, { answer: null });
    const both = await Promise.all(
      [0, 1].map((option) => call(`${T1}/quiz`, { answer: { question: 0, option } })),
    );
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(memory.db.quizzes[0]?.responses).toHaveLength(1);
  });

  it("VER-06: the cron closes a quiz nobody finished", async () => {
    await takeQuiz(T1, [0]);
    now = at(9);
    await sweepGrading(deps);
    expect(task().status).toBe("submitted");
    now = at(10);
    await sweepGrading(deps);
    expect(memory.db.submissions[0]?.verdict).toBe("pass"); // one right answer is enough here
  });

  it("there is no quiz outside a submission", async () => {
    expect((await call(`${T2}/quiz`, { answer: null })).json).toEqual({ error: "NO_QUIZ" });
    await takeQuiz(T1, [0, 0]);
    expect((await call(`${T1}/quiz`, { answer: null })).json).toEqual({ error: "NO_QUIZ" });
    expect((await call(`${T1}/quiz`, { answer: { question: 0, option: 9 } })).status).toBe(400);
  });
});

it("APL-06: an old debt that failed for good can be appealed", async () => {
  const debt = { date: "2026-12-01", isDebt: true, debtSince: "2026-12-01", attempts: 1 };
  setup([row(T1, "exam_explain", debt)]);
  textScore = 10;
  await handInText();
  now = at(1);
  await takeQuiz(T1, [0, 0]);
  expect(task().status).toBe("failed");
  textScore = 90;
  now = at(2);
  expect((await call(`${T1}/appeal`, {})).json.task).toMatchObject({
    status: "passed",
    submission: { appeal: "won" },
  });
});

describe("appeals", () => {
  beforeEach(async () => {
    textScore = 10;
    await handInText();
    now = at(2);
    await takeQuiz(T1, [0, 0]);
    now = at(3);
  });

  it("APL-08: another model grades; a win passes the task", async () => {
    expect(task().status).toBe("active");
    textScore = 80;
    const { json } = await call(`${T1}/appeal`, {});
    expect(json.task).toMatchObject({
      status: "passed",
      // The grade that counts, not the one that was appealed.
      submission: { verdict: "pass", appeal: "won", score: 80, reason: null },
    });
    expect(vi.mocked(deps.gradeText).mock.calls[1]?.[0].except).toBe("model-a");
    expect(events.at(-1)).toMatchObject({ type: "APPEAL_RESOLVED", won: true });
  });

  it("APL-02: a lost appeal is the only one for seven days", async () => {
    expect((await call(`${T1}/appeal`, {})).json.task.submission.appeal).toBe("lost");
    expect((await call(`${T1}/appeal`, {})).json).toEqual({ error: "APPEAL_LIMIT" });
  });

  it("APL-08: without AI the appeal waits, blocks the task and is tried again", async () => {
    const grade = deps.gradeText;
    deps.gradeText = down;
    expect((await call(`${T1}/appeal`, {})).json.task.submission.appeal).toBe("pending");
    expect((await call(`${T1}/start`, {})).json).toEqual({ error: "APPEAL_PENDING" });
    deps.gradeText = grade;
    textScore = 80;
    now = at(18);
    await sweepGrading(deps);
    expect(task().status).toBe("passed");
  });

  it("APL-07: the cron closes an appeal that ran out without asking the AI again", async () => {
    deps.gradeText = vi.fn(down);
    await call(`${T1}/appeal`, {});
    now = "2026-12-07T17:16:00.000Z";
    await sweepGrading(deps);
    expect(memory.db.appeals[0]?.result).toBe("lost");
    expect(deps.gradeText).toHaveBeenCalledTimes(1);
  });

  it("APL-07: an appeal that ran out is lost and the task starts again", async () => {
    deps.gradeText = down;
    await call(`${T1}/appeal`, {});
    now = "2026-12-07T17:16:00.000Z";
    expect((await call(`${T1}/start`, {})).json.task.status).toBe("active");
    expect(memory.db.appeals[0]?.result).toBe("lost");
  });
});

it("APL-03: a failed quiz cannot be appealed, even with a failed grade", async () => {
  textScore = 10;
  await handInText();
  await takeQuiz(T1, [1, 1]);
  expect((await call(`${T1}/appeal`, {})).json).toEqual({ error: "NOT_APPEALABLE" });
});
