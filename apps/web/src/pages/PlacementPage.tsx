import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { useI18n } from "../i18n/I18nProvider";
import type { PlacementSubmit, PlacementView } from "../lib/api";
import {
  formatClock,
  latestAnswers,
  saveAnswers,
  secondsUntil,
  shouldHandIn,
  shownError,
} from "./placementView";
import { useAction } from "./useAction";

type Props = {
  view: PlacementView;
  /** When the view arrived (ms); the clock runs from there. */
  receivedAt: number;
  now?: () => number;
  /** Handlers throw ApiError; the page explains it. */
  onStart: () => Promise<void>;
  onSubmit: (body: PlacementSubmit) => Promise<void>;
};
type Test = NonNullable<PlacementView["test"]>;
type QuizTest = Extract<Test, { questions: unknown }>;
type ProblemTest = Extract<Test, { problem: unknown }>;

const ERRORS = [
  "PLACEMENT_EXPIRED",
  "PLACEMENT_CHANGED",
  "NOT_SOLVED_YET",
  "DRAFT_CHANGED",
  "LEETCODE_USER_NOT_FOUND",
  "LEETCODE_UNAVAILABLE",
  "AI_UNAVAILABLE",
] as const;
const TICK_MS = 1000;
const storage = () => (typeof localStorage === "undefined" ? null : localStorage);

function useSecondsLeft(secondsLeft: number, receivedAt: number, now: () => number): number {
  const [time, setTime] = useState(now);
  useEffect(() => {
    const timer = setInterval(() => setTime(now()), TICK_MS);
    return () => clearInterval(timer);
  }, [now]);
  return secondsUntil({ secondsLeft, receivedAt }, time);
}

function Clock({ left }: { left: number }) {
  const { t } = useI18n();
  return (
    <p className="sticky top-0 z-10 bg-white py-2 font-medium text-sm">
      {left > 0 ? t("onboarding.placement.left") : t("onboarding.placement.timeUp")}{" "}
      <span role="timer" className="tabular-nums">
        {formatClock(left)}
      </span>
    </p>
  );
}

function Quiz({
  test,
  left,
  busy,
  onSubmit,
}: {
  test: QuizTest;
  left: number;
  busy: boolean;
  onSubmit: (answers: (number | null)[]) => void;
}) {
  const { t } = useI18n();
  const latest = (own: (number | null)[]) => {
    const store = storage();
    return store === null ? own : latestAnswers(store, test.id, own);
  };
  const [answers, setAnswers] = useState(() => latest(test.questions.map(() => null)));
  const blank = answers.filter((a) => a === null).length;
  const handIn = () => onSubmit(latest(answers));

  // Follow the choices made in another tab with the same test.
  const sync = useEffectEvent(() => setAnswers(latest));
  useEffect(() => {
    const listener = () => sync();
    window.addEventListener("storage", listener);
    return () => window.removeEventListener("storage", listener);
  }, []);

  const sent = useRef(false);
  const autoHandIn = useEffectEvent(handIn);
  useEffect(() => {
    if (!shouldHandIn({ left, busy, sent: sent.current })) return;
    sent.current = true;
    autoHandIn();
  }, [left, busy]);

  function choose(question: number, option: number) {
    const next = latest(answers).map((a, i) => (i === question ? option : a));
    setAnswers(next);
    const store = storage();
    if (store !== null) saveAnswers(store, test.id, next);
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        handIn();
      }}
    >
      <Clock left={left} />
      {test.questions.map((q, i) => (
        <fieldset key={q.question} className="flex flex-col gap-2 border-neutral-200 border-b pb-4">
          <legend className="mb-2 font-medium text-sm">
            {i + 1}. {q.question}
          </legend>
          {q.options.map((option, j) => (
            <label key={option} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                className="mt-1"
                name={`question-${i}`}
                disabled={busy}
                checked={answers[i] === j}
                onChange={() => choose(i, j)}
              />
              {option}
            </label>
          ))}
        </fieldset>
      ))}
      <div className="flex items-center justify-between gap-2">
        <p className="text-neutral-600 text-sm">
          {t("onboarding.placement.blank", { count: blank })}
        </p>
        <Button type="submit" disabled={busy}>
          {t("onboarding.placement.submit")}
        </Button>
      </div>
    </form>
  );
}

function Problem({
  test,
  left,
  busy,
  onSubmit,
}: {
  test: ProblemTest;
  left: number;
  busy: boolean;
  onSubmit: (giveUp: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <Clock left={left} />
      <a
        className="font-medium underline"
        href={`https://leetcode.com/problems/${test.problem.slug}/`}
        target="_blank"
        rel="noreferrer"
      >
        {test.problem.title}
      </a>
      <p className="text-neutral-600 text-sm">{t("onboarding.placement.problemHint")}</p>
      <div className="flex justify-end gap-2">
        {left > 0 && (
          <Button variant="ghost" disabled={busy} onClick={() => onSubmit(true)}>
            {t("onboarding.placement.giveUp")}
          </Button>
        )}
        <Button disabled={busy} onClick={() => onSubmit(false)}>
          {t(left > 0 ? "onboarding.placement.check" : "onboarding.placement.finish")}
        </Button>
      </div>
    </div>
  );
}

function Running({
  test,
  receivedAt,
  now,
  busy,
  onSubmit,
}: {
  test: Test;
  receivedAt: number;
  now: () => number;
  busy: boolean;
  onSubmit: (body: PlacementSubmit) => void;
}) {
  const left = useSecondsLeft(test.secondsLeft, receivedAt, now);
  const placementId = test.id;
  return "questions" in test ? (
    <Quiz
      test={test}
      left={left}
      busy={busy}
      onSubmit={(answers) => onSubmit({ placementId, answers })}
    />
  ) : (
    <Problem
      test={test}
      left={left}
      busy={busy}
      onSubmit={(giveUp) => onSubmit({ placementId, giveUp })}
    />
  );
}

function Intro({
  view,
  busy,
  onStart,
}: {
  view: PlacementView;
  busy: boolean;
  onStart: () => void;
}) {
  const { t } = useI18n();
  const { questions, minutes } = view;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">
        {view.kind === "quiz"
          ? t("onboarding.placement.quizIntro", { questions, minutes })
          : t("onboarding.placement.leetcodeIntro", { minutes })}
      </p>
      <p className="text-neutral-600 text-sm">{t("onboarding.placement.honest")}</p>
      <Button className="self-end" disabled={busy} onClick={onStart}>
        {t("onboarding.placement.start")}
      </Button>
      {busy && view.kind === "quiz" && (
        <p className="text-neutral-600 text-sm">{t("onboarding.placement.busy")}</p>
      )}
    </div>
  );
}

function Result({ result }: { result: NonNullable<PlacementView["result"]> }) {
  const { t } = useI18n();
  const fromStats = "solved" in result;
  // LeetCode tags are slugs; quiz topics are titles.
  const weak = fromStats ? result.weakAreas.map((w) => w.replaceAll("-", " ")) : result.weakAreas;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="font-medium">
        {t("onboarding.placement.level", {
          level: t(`onboarding.placement.level.${result.level}`),
        })}
      </p>
      {fromStats ? (
        <>
          <p>{t("onboarding.placement.solved", result.solved)}</p>
          <p>
            {t(
              result.solvedInTime
                ? "onboarding.placement.inTime"
                : "onboarding.placement.notInTime",
            )}
          </p>
        </>
      ) : (
        <p>{t("onboarding.placement.score", { correct: result.correct, total: result.total })}</p>
      )}
      {weak.length > 0 && (
        <>
          <p>{t("onboarding.placement.weak")}</p>
          <ul className="list-disc pl-5 text-neutral-700">
            {weak.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </>
      )}
      <a className="self-end font-medium underline" href="/onboarding/schedule">
        {t("onboarding.placement.next")}
      </a>
    </div>
  );
}

/** Plan §7 step 4: the placement test and its result (ONB-07 to ONB-10). */
export function PlacementPage({ view, receivedAt, now = Date.now, onStart, onSubmit }: Props) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  // While a new test is being written, the old one's end is no longer news.
  const problem = busy ? null : shownError(view, error);
  let content: ReactNode;
  if (view.result !== null) content = <Result result={view.result} />;
  else if (view.test !== null)
    content = (
      <Running
        key={view.test.id}
        test={view.test}
        receivedAt={receivedAt}
        now={now}
        busy={busy}
        onSubmit={(body) => void run(() => onSubmit(body))}
      />
    );
  else content = <Intro view={view} busy={busy} onStart={() => void run(onStart)} />;
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-6">
      <header className="flex items-start justify-between gap-4">
        <h1 className="font-semibold text-xl">{t("onboarding.placement.title")}</h1>
        <a className="text-neutral-600 text-sm underline" href="/onboarding/sources">
          {t("onboarding.placement.back")}
        </a>
      </header>
      <Card className="flex flex-col gap-3">
        {content}
        {problem !== null && (
          <p role="alert" className="text-red-700 text-sm">
            {t(`onboarding.placement.error.${ERRORS.find((e) => e === problem) ?? "UNKNOWN"}`)}
          </p>
        )}
      </Card>
    </main>
  );
}
