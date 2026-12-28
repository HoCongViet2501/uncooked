import { describe, expect, it } from "vitest";
import { answerQuiz, type QuizRun, quizTurn, quizWindowEnd, scoreQuiz } from "./quiz";

const T0 = "2026-12-07T13:00:00.000Z";
const at = (seconds: number) => new Date(Date.parse(T0) + seconds * 1000).toISOString();
const run = (over: Partial<QuizRun> = {}): QuizRun => ({
  total: 3,
  seconds: 45,
  endsAt: at(600),
  responses: [],
  questionStartedAt: null,
  ...over,
});

describe("VER-06: quiz clock", () => {
  it("VER-06: the clock of a question starts when it is shown", () => {
    const { run: opened, question } = quizTurn(run(), at(100));
    expect(question).toEqual({ index: 0, secondsLeft: 45 });
    expect(opened.questionStartedAt).toBe(at(100));
    // Reloading the page gives the same question and what is left of its time.
    expect(quizTurn(opened, at(130)).question).toEqual({ index: 0, secondsLeft: 15 });
    // In the grace seconds the question is still open but shows no time.
    expect(quizTurn(opened, at(148)).question).toEqual({ index: 0, secondsLeft: 0 });
  });

  it("VER-06: looking again changes nothing", () => {
    const opened = quizTurn(run(), T0).run;
    expect(quizTurn(opened, at(10)).run).toBe(opened);
  });

  it("VER-06: an answer in time counts and closes the question", () => {
    const opened = quizTurn(run(), T0).run;
    const answered = answerQuiz(opened, { question: 0, option: 2 }, at(49));
    expect(answered).toEqual({
      ok: true,
      value: { ...opened, responses: [2], questionStartedAt: null },
    });
  });

  it("VER-06: a late answer is wrong", () => {
    const opened = quizTurn(run(), T0).run;
    const late = answerQuiz(opened, { question: 0, option: 2 }, at(51));
    expect(late.ok && late.value.responses).toEqual([null]);
  });

  it("VER-06: a question that ran out is wrong and the next one starts now", () => {
    const opened = quizTurn(run(), T0).run;
    const next = quizTurn(opened, at(200));
    expect(next.run.responses).toEqual([null]);
    expect(next.question).toEqual({ index: 1, secondsLeft: 45 });
  });

  it("VER-06: only the open question can be answered, and only once", () => {
    const opened = quizTurn(run({ responses: [1] }), T0).run;
    const closed = { ok: false, code: "QUESTION_CLOSED" };
    expect(answerQuiz(opened, { question: 0, option: 1 }, at(5))).toEqual(closed);
    expect(answerQuiz(opened, { question: 2, option: 1 }, at(5))).toEqual(closed);
    // Not shown yet.
    expect(answerQuiz(run(), { question: 0, option: 1 }, at(5))).toEqual(closed);
  });

  it("VER-06: the quiz closes with its window; open questions are wrong", () => {
    const opened = quizTurn(run({ responses: [1] }), at(580)).run;
    expect(quizTurn(opened, at(590)).question).toEqual({ index: 1, secondsLeft: 10 });
    const over = quizTurn(opened, at(600));
    expect(over.question).toBeNull();
    expect(over.run.responses).toEqual([1, null, null]);
    expect(answerQuiz(opened, { question: 1, option: 0 }, at(600))).toEqual({
      ok: false,
      code: "QUIZ_CLOSED",
    });
  });

  it("VER-06: nothing is left after the last answer", () => {
    expect(quizTurn(run({ responses: [1, 2, null] }), at(10)).question).toBeNull();
  });

  it("VER-06: the window starts when the quiz is ready", () => {
    expect(quizWindowEnd(T0, at(-3600))).toBe(at(600));
    expect(quizWindowEnd(T0, at(120))).toBe(at(720));
    // Settlement waits 15 minutes for a verdict (SETTLE-07).
    expect(quizWindowEnd(T0, at(480))).toBe(at(900));
    // Written very late: the user still gets the whole window.
    expect(quizWindowEnd(T0, at(840))).toBe(at(1440));
  });

  it("VER-06: missing answers are wrong", () => {
    expect(scoreQuiz([1, null, 0], [1, 2, 0], 2)).toEqual({ correct: 2, passed: true });
    expect(scoreQuiz([1, null], [1, 2, 0], 2)).toEqual({ correct: 1, passed: false });
  });
});
