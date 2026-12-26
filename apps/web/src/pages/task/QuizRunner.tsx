import { GRADING } from "@repo/config";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { useI18n } from "../../i18n/I18nProvider";
import { ApiError, type QuizAnswer, type QuizView } from "../../lib/api";
import { errorText } from "../codes";
import { formatClock } from "../placementView";
import { useAction } from "../useAction";
import { useSecondsLeft } from "../useSecondsLeft";

type Turn = Extract<QuizView, { finished: false }> & { receivedAt: number };
const RETRY_MS = 2000;
/** The server closes a question this many tries after its time; then the next one can be asked for. */
const TRIES_IN_GRACE = Math.ceil((GRADING.QUIZ_GRACE_SECONDS + 1) / (RETRY_MS / 1000));
/** The quiz ended elsewhere, or the contract did: the task says how it stands. */
const OVER = ["NO_QUIZ", "NOT_FOUND", "NO_CONTRACT"];

type QuestionProps = {
  turn: Turn;
  busy: boolean;
  now: () => number;
  /** Null: the question ran out without an answer. */
  onAnswer: (option: number | null) => void;
};

/** One question with its own clock. Remounted for each answer of the server. */
function Question({ turn, busy, now, onAnswer }: QuestionProps) {
  const { t } = useI18n();
  const [choice, setChoice] = useState<number | null>(null);
  const left = useSecondsLeft(turn.secondsLeft, turn.receivedAt, now);

  const heading = useRef<HTMLLegendElement>(null);
  // The question before it, and the button that was pressed, are gone.
  useEffect(() => heading.current?.focus(), []);

  // The choice made in time is sent until it gets through or the grace is over.
  const timeUp = useEffectEvent((tries: number) => {
    if (busy) return;
    if (tries >= TRIES_IN_GRACE) onAnswer(null);
    else if (choice !== null) onAnswer(choice);
  });
  const over = left === 0;
  useEffect(() => {
    if (!over) return;
    let tries = 0;
    timeUp(tries);
    const timer = setInterval(() => {
      tries += 1;
      timeUp(tries);
    }, RETRY_MS);
    return () => clearInterval(timer);
  }, [over]);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (choice !== null) onAnswer(choice);
      }}
    >
      <p className="flex justify-between font-medium text-sm">
        <span>{t("task.quiz.progress", { index: turn.index + 1, total: turn.total })}</span>
        <span>
          {over ? t("task.quiz.timeUp") : t("task.quiz.left")}{" "}
          <span role="timer" className="tabular-nums">
            {formatClock(left)}
          </span>
        </span>
      </p>
      <fieldset className="flex flex-col gap-2" disabled={busy || over}>
        <legend ref={heading} tabIndex={-1} className="mb-2 font-medium outline-none">
          {turn.question}
        </legend>
        {turn.options.map((option, i) => (
          <label key={option} className="flex items-start gap-2 py-1">
            <input
              type="radio"
              name="option"
              className="mt-1"
              checked={choice === i}
              onChange={() => setChoice(i)}
            />
            {option}
          </label>
        ))}
      </fieldset>
      <Button type="submit" className="self-end" disabled={busy || over || choice === null}>
        {t("task.quiz.answer")}
      </Button>
    </form>
  );
}

type Props = {
  rule: { questions: number; secondsPerQuestion: number };
  /** The quiz began earlier: its clock runs, so go on at once. */
  running: boolean;
  now: () => number;
  onQuiz: (answer: QuizAnswer | null) => Promise<QuizView>;
  onFinished: () => Promise<void>;
};

/** VER-06: one question at a time. The server keeps the clock; this page only shows it. */
export function QuizRunner({ rule, running, now, onQuiz, onFinished }: Props) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const [turn, setTurn] = useState<Turn | null>(null);
  const [finished, setFinished] = useState<{ correct: number; total: number } | null>(null);

  async function step(answer: QuizAnswer | null): Promise<void> {
    let view: QuizView;
    try {
      view = await onQuiz(answer);
    } catch (e) {
      if (e instanceof ApiError && OVER.includes(e.code)) return onFinished();
      throw e;
    }
    if (view.finished) {
      setFinished(view);
      setTurn(null);
      await onFinished();
    } else setTurn({ ...view, receivedAt: now() });
  }
  const send = (answer: QuizAnswer | null) => void run(() => step(answer));

  const resumed = useRef(false);
  const resume = useEffectEvent(() => send(null));
  useEffect(() => {
    if (!running || resumed.current) return;
    resumed.current = true;
    resume();
  }, [running]);

  // Answered in another tab, or too late: show the question that is open now.
  const refresh = useEffectEvent(() => send(null));
  useEffect(() => {
    if (error === "QUESTION_CLOSED") refresh();
  }, [error]);

  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (finished !== null) title.current?.focus();
  }, [finished]);

  const problem = error === null || error === "QUESTION_CLOSED" ? null : errorText(error);
  return (
    <section className="flex flex-col gap-3">
      <h2 ref={title} tabIndex={-1} className="font-semibold outline-none">
        {t("task.quiz.title")}
      </h2>
      {finished !== null && <p>{t("task.quiz.finished", finished)}</p>}
      {finished === null && turn === null && (
        <>
          <p className="text-sm">
            {t("task.quiz.intro", { count: rule.questions, seconds: rule.secondsPerQuestion })}
          </p>
          <p className="text-neutral-600 text-sm">
            {t("task.quiz.window", { minutes: GRADING.QUIZ_WINDOW_MIN })}
          </p>
          <Button
            className="self-end"
            disabled={busy}
            onClick={() => {
              resumed.current = true;
              send(null);
            }}
          >
            {t("task.quiz.start")}
          </Button>
        </>
      )}
      {turn !== null && (
        <Question
          key={`${turn.index} ${turn.receivedAt}`}
          turn={turn}
          busy={busy}
          now={now}
          onAnswer={(option) => send(option === null ? null : { question: turn.index, option })}
        />
      )}
      {problem !== null && (
        <p role="alert" className="text-red-700 text-sm">
          {t(problem.key, problem.params)}
        </p>
      )}
    </section>
  );
}
