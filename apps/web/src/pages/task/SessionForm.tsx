import { RULES } from "@repo/config";
import { SOLUTION_EXPLANATION, type VerifyMethod } from "@repo/playbooks";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { Alert } from "../../components/ui/notice";
import { useI18n } from "../../i18n/I18nProvider";
import type { TaskView } from "../../lib/api";
import { browserStorage } from "../../lib/storage";
import { errorText } from "../codes";
import { formatClock } from "../placementView";
import { useAction } from "../useAction";
import { useSecondsLeft } from "../useSecondsLeft";
import { draftKey, loadDraft, saveDraft } from "./draft";
import { PhotoPicker } from "./PhotoPicker";
import { TextEditor } from "./TextEditor";

export type HandIn = { text?: string; pastedChars?: number; photo?: Blob };

type Props = {
  task: TaskView;
  session: NonNullable<TaskView["session"]>;
  receivedAt: number;
  now: () => number;
  onSubmit: (work: HandIn) => Promise<void>;
};
const seconds = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 1000;
const find = <T extends VerifyMethod["type"]>(verify: VerifyMethod[], type: T) =>
  verify.find((m): m is Extract<VerifyMethod, { type: T }> => m.type === type);

function Clock({ task, session, receivedAt, now }: Omit<Props, "onSubmit">) {
  const { t } = useI18n();
  const total = seconds(session.startedAt, session.endsAt);
  const left = useSecondsLeft(seconds(task.now, session.endsAt), receivedAt, now);
  const count = task.timeboxMin;
  return (
    <div className="sticky top-0 z-10 -mx-5 -mt-5 rounded-t-lg border-line border-b bg-surface px-5 py-4 text-sm sm:-mx-6 sm:-mt-6 sm:px-6">
      <p className="flex items-baseline justify-between gap-4 font-semibold">
        {left > 0 ? t("task.clock") : t("task.sessionOver")}{" "}
        <span role="timer" className="figure">
          {formatClock(left)}
        </span>
      </p>
      {left > 0 && total - left > count * 60 && (
        <p className="text-muted">{t("task.overtime", { count })}</p>
      )}
      {session.violations > 0 && (
        <p className="text-danger">
          {t("task.violations", {
            count: session.violations,
            max: RULES.OFFTASK_VOID_THRESHOLD,
          })}
        </p>
      )}
    </div>
  );
}

/** The running session: its clock and the evidence each verifier asks for. */
export function SessionForm({ task, session, receivedAt, now, onSubmit }: Props) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const [draft, setDraft] = useState(() => loadDraft(browserStorage(), task.id));
  const [photo, setPhoto] = useState<Blob | null>(null);
  // Once LeetCode was down the text stays, also if the next try fails for another reason, and one
  // that was begun before a reload is still there (VER-10).
  const [down, setDown] = useState(false);
  const [begun] = useState(draft.text !== "");
  const explain = down || begun;
  useEffect(() => {
    const follow = (e: StorageEvent) => {
      if (e.key === draftKey(task.id)) setDraft(loadDraft(browserStorage(), task.id));
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, [task.id]);

  const { verify } = task;
  const text = find(verify, "ai_text") ?? (explain ? SOLUTION_EXPLANATION.method : undefined);
  const image = find(verify, "ai_image");
  const quiz = find(verify, "quiz");

  async function handIn() {
    try {
      await onSubmit({
        ...(text === undefined
          ? {}
          : { text: draft.text, pastedChars: Math.min(draft.pasted, draft.text.length) }),
        ...(image === undefined || photo === null ? {} : { photo }),
      });
    } catch (e) {
      if (e instanceof Error && "code" in e && e.code === "LEETCODE_DOWN") setDown(true);
      throw e;
    }
  }
  const problem = error === null ? null : errorText(error);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(handIn);
      }}
    >
      <Clock task={task} session={session} receivedAt={receivedAt} now={now} />
      {find(verify, "leetcode_ac") && (
        <p className="text-sm">{t(down ? "task.leetcode.down" : "task.leetcode.hint")}</p>
      )}
      {find(verify, "github_commit") && <p className="text-sm">{t("task.github.hint")}</p>}
      {text !== undefined && (
        <TextEditor
          draft={draft}
          rule={{ minWords: text.minWords ?? 1, maxPasteChars: text.maxPasteChars }}
          disabled={busy}
          onChange={(next) => {
            setDraft(next);
            saveDraft(browserStorage(), task.id, next);
          }}
        />
      )}
      {image !== undefined && (
        <PhotoPicker code={session.code} photo={photo} disabled={busy} onChange={setPhoto} />
      )}
      {(text !== undefined || image !== undefined) && (
        <p className="text-muted text-sm">{t("task.text.aiNotice")}</p>
      )}
      {quiz !== undefined && (
        <p className="text-muted text-sm">{t("task.finish", { count: quiz.questions })}</p>
      )}
      {problem !== null && <Alert>{t(problem.key, problem.params)}</Alert>}
      <Button
        type="submit"
        className="self-end"
        disabled={busy || (image !== undefined && photo === null)}
      >
        {t("task.submit")}
      </Button>
      {busy && (
        <p role="status" className="self-end text-muted text-sm">
          {t("task.submitting")}
        </p>
      )}
    </form>
  );
}
