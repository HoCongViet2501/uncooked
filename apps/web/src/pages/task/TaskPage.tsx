import { RULES } from "@repo/config";
import type { VerifyMethod } from "@repo/playbooks";
import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { useI18n } from "../../i18n/I18nProvider";
import type { QuizAnswer, QuizView, SubmissionView, TaskView } from "../../lib/api";
import { blockedText, errorText } from "../codes";
import { useAction } from "../useAction";
import { QuizRunner } from "./QuizRunner";
import { type HandIn, SessionForm } from "./SessionForm";

type Props = {
  task: TaskView;
  /** When the task arrived (ms); the clocks run from there. */
  receivedAt: number;
  now?: () => number;
  /** Handlers throw ApiError; the page explains it. */
  onStart: () => Promise<void>;
  onSubmit: (work: HandIn) => Promise<void>;
  onQuiz: (answer: QuizAnswer | null) => Promise<QuizView>;
  onQuizFinished: () => Promise<void>;
  onAppeal: () => Promise<void>;
  taskLink: (taskId: string, className: string, children: ReactNode) => ReactNode;
  boardLink: (className: string, children: ReactNode) => ReactNode;
};
const LINK = "font-medium text-sm underline";

function EvidenceLine({ method }: { method: VerifyMethod }) {
  const { t } = useI18n();
  switch (method.type) {
    case "leetcode_ac":
      return t("task.evidence.leetcode_ac");
    case "github_commit": {
      const text = t("task.evidence.github_commit", { lines: method.minChangedLines });
      const path = method.pathGlob;
      return path === undefined ? text : `${text} ${t("task.evidence.path", { path })}`;
    }
    case "ai_text":
      return t("task.evidence.ai_text", { words: method.minWords ?? 1 });
    case "ai_image":
      return t("task.evidence.ai_image");
    case "quiz":
      return t("task.evidence.quiz", {
        count: method.questions,
        seconds: method.secondsPerQuestion,
        min: method.minCorrect,
      });
    default:
      return t("task.evidence.other");
  }
}

function Lines({ title, items }: { title: string; items: ReactNode[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <h2 className="font-semibold">{title}</h2>
      <ul className="list-disc pl-5">
        {items.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the lines of a task never move
          <li key={i} className="break-words">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Brief({ task }: { task: TaskView }) {
  const { t } = useI18n();
  const { title, why, link, timeboxMin } = task;
  return (
    <Card className="flex flex-col gap-4">
      <p className="text-neutral-600 text-sm">
        {t("task.timebox", { count: timeboxMin, limit: task.limitMin })}
      </p>
      {why !== null && <p className="text-sm">{t("task.why", { why })}</p>}
      {link !== null && (
        <a className={LINK} href={link} target="_blank" rel="noreferrer">
          {t("task.link", { title })}
        </a>
      )}
      <Lines title={t("task.steps")} items={task.instructions} />
      <Lines title={t("task.acceptance")} items={task.acceptance} />
      <Lines
        title={t("task.evidence")}
        items={task.verify.map((m) => <EvidenceLine key={m.type} method={m} />)}
      />
    </Card>
  );
}

type VerdictProps = {
  task: TaskView;
  submission: SubmissionView;
  heading: RefObject<HTMLHeadingElement | null>;
};

/** The latest submission once it has a verdict. */
function Verdict({ task, submission, heading }: VerdictProps) {
  const { t } = useI18n();
  const { verdict, verifier, score, feedback, reason, quizScore, appeal, attemptNo } = submission;
  const left = RULES.ATTEMPTS_PER_TASK - task.attempts;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <h2 ref={heading} tabIndex={-1} className="font-semibold text-base outline-none">
        {t(verdict === "pass" ? "task.result.pass" : "task.result.fail")}{" "}
        <span className="font-normal text-neutral-600 text-sm">
          {t("task.result.attempt", { number: attemptNo })}
        </span>
      </h2>
      {verdict === "fail" && reason === null && (
        <p>{t(verifier === "quiz" ? "task.result.failedBy.quiz" : "task.result.failedBy.ai")}</p>
      )}
      {reason !== null && <p>{t(`task.result.reason.${reason}`)}</p>}
      {score !== null && <p>{t("task.result.score", { score: Math.round(score) })}</p>}
      {feedback !== null && <p className="break-words">{feedback}</p>}
      {quizScore !== null && <p>{t("task.result.quiz", quizScore)}</p>}
      {appeal !== null && <p>{t(`task.appeal.${appeal}`)}</p>}
      {verdict === "fail" && task.status === "active" && left > 0 && (
        <p>{t("task.result.retry", { count: left })}</p>
      )}
      {task.status === "failed" && <p>{t("task.result.out")}</p>}
    </div>
  );
}

function Checking({ submission }: { submission: SubmissionView }) {
  const { t } = useI18n();
  const { grading, quiz } = submission;
  const quizLeft = quiz === "open" || quiz === "running" || quiz === "preparing";
  return (
    <div role="status" className="flex flex-col gap-2 text-sm">
      <h2 className="font-semibold text-base">{t("task.checking.title")}</h2>
      {grading.length > 0 && <p>{t("task.checking.grading")}</p>}
      {grading.length === 0 && quizLeft && <p>{t("task.checking.graded")}</p>}
      {quiz === "preparing" && <p>{t("task.checking.quizPreparing")}</p>}
      {grading.length === 0 && !quizLeft && <p>{t("task.checking.wait")}</p>}
    </div>
  );
}

/** Starting, or why it cannot start (BOARD-03). */
function Start({ task, onStart }: { task: TaskView; onStart: () => Promise<void> }) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const block = task.blocked === null ? null : blockedText(task.blocked);
  const problem = error === null ? null : errorText(error);
  const again = task.status === "active";
  return (
    <div className="flex flex-col gap-3 text-sm">
      {task.lapsed && <p>{t("task.lapsed")}</p>}
      {task.voided && <p>{t("task.voided", { max: RULES.OFFTASK_VOID_THRESHOLD })}</p>}
      {block !== null && <p>{t(block.key, block.params)}</p>}
      {problem !== null && problem.key !== block?.key && (
        <p role="alert" className="text-red-700">
          {t(problem.key, problem.params)}
        </p>
      )}
      {block === null && (
        <Button className="self-end" disabled={busy} onClick={() => void run(onStart)}>
          {t(again ? "task.restart" : "task.start")}
        </Button>
      )}
      {busy && (
        <p role="status" className="self-end text-neutral-600">
          {t("task.starting")}
        </p>
      )}
    </div>
  );
}

/** The button while there may be an appeal (BOARD-04), and why the last one was refused. */
function Appeal({ allowed, onAppeal }: { allowed: boolean; onAppeal: () => Promise<void> }) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const problem = error === null ? null : errorText(error);
  if (!allowed && problem === null) return null;
  return (
    <div className="flex flex-col gap-2 border-neutral-200 border-t pt-4 text-sm">
      {allowed && (
        <p className="text-neutral-600">{t("task.appeal.hint", { count: RULES.APPEALS_PER_7D })}</p>
      )}
      {problem !== null && (
        <p role="alert" className="text-red-700">
          {t(problem.key, problem.params)}
        </p>
      )}
      {allowed && (
        <Button
          variant="outline"
          className="self-end"
          disabled={busy}
          onClick={() => void run(onAppeal)}
        >
          {t(busy ? "task.appeal.pending" : "task.appeal.button")}
        </Button>
      )}
    </div>
  );
}

/** One task from start to verdict (rules-spec §20, §21). The server decides every step. */
export function TaskPage(props: Props) {
  const { task, receivedAt, now = Date.now, taskLink, boardLink } = props;
  const { t } = useI18n();
  const { session, submission, status } = task;
  const quiz = task.verify.find((m) => m.type === "quiz");
  const checking = status === "submitted" && submission !== null;
  const startable = status === "scheduled" || status === "active";
  const verdict = submission !== null && submission.verdict !== null;
  const canQuiz = submission?.quiz === "open" || submission?.quiz === "running";
  const closed = status === "passed" || status === "failed" || status === "cancelled";

  // What the user pressed is gone after each step, so the focus goes to what is new.
  const statusLine = useRef<HTMLParagraphElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const step = [status, session?.startedAt, submission?.attemptNo, submission?.verdict].join(" ");
  const shown = useRef({ step, verdict });
  useEffect(() => {
    const before = shown.current;
    if (before.step === step) return;
    shown.current = { step, verdict };
    (verdict && !before.verdict ? result : statusLine).current?.focus();
  }, [step, verdict]);

  return (
    <main className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        {boardLink("text-neutral-600 text-sm underline", t("task.back"))}
        <h1 className="break-words font-semibold text-xl">{task.title}</h1>
        <p ref={statusLine} tabIndex={-1} className="text-neutral-600 text-sm outline-none">
          {[
            ...(task.isDebt ? [t("task.isDebt")] : []),
            t(session !== null ? "task.inSession" : `task.status.${status}`),
          ].join(" · ")}
        </p>
      </header>
      {verdict && (
        <Card className="flex flex-col gap-4">
          <Verdict task={task} submission={submission} heading={result} />
          <Appeal allowed={task.canAppeal} onAppeal={props.onAppeal} />
          {closed && (
            <div className="flex flex-col gap-2">
              {task.replacedBy !== null &&
                taskLink(task.replacedBy, LINK, t("task.result.replacement"))}
              {boardLink(LINK, t("task.result.next"))}
            </div>
          )}
        </Card>
      )}
      {checking && (
        <Card className="flex flex-col gap-6">
          {canQuiz && quiz !== undefined && (
            <QuizRunner
              key={submission.attemptNo}
              rule={quiz}
              running={submission.quiz === "running"}
              now={now}
              onQuiz={props.onQuiz}
              onFinished={props.onQuizFinished}
            />
          )}
          <Checking submission={submission} />
        </Card>
      )}
      {startable && session === null && (
        <Card>
          <Start task={task} onStart={props.onStart} />
        </Card>
      )}
      {!closed && !checking && <Brief task={task} />}
      {session !== null && (
        <Card>
          <SessionForm
            key={session.startedAt}
            task={task}
            session={session}
            receivedAt={receivedAt}
            now={now}
            onSubmit={props.onSubmit}
          />
        </Card>
      )}
    </main>
  );
}
