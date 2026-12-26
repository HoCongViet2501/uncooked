import { PERSONA_NAME, RULES } from "@repo/config";
import { type FormEvent, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import type { AcceptedGoal } from "../lib/api";

export type GoalError =
  | "DEADLINE_TOO_SOON"
  | "DEADLINE_TOO_FAR"
  | "INVALID_DEADLINE"
  | "CLARIFY_LIMIT"
  | "AI_UNAVAILABLE"
  | "UNKNOWN";

type Props = {
  examples: string[];
  /** Open questions from the AI for this round (ONB-02). */
  questions: string[];
  error: GoalError | null;
  accepted: AcceptedGoal | null;
  /** Resolves true when the request went through; answers are kept for a retry otherwise. */
  onSubmit: (text: string, answers: string[]) => Promise<boolean>;
};

const area = "min-h-20 w-full rounded-md border border-neutral-300 bg-white p-2 text-sm";

/** Plan §7 step 2: free text in, a measurable goal out; the AI may ask back (ONB-02). */
export function GoalForm({ examples, questions, error, accepted, onSubmit }: Props) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [answers, setAnswers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const sent = await onSubmit(
        text,
        questions.map((_, i) => answers[i] ?? ""),
      );
      if (sent) setAnswers([]);
    } finally {
      setBusy(false);
    }
  }

  if (accepted !== null) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center p-6">
        <Card className="flex flex-col gap-2">
          <h1 className="text-xl font-semibold">{t("onboarding.goal.accepted")}</h1>
          <p className="font-medium">{accepted.statement}</p>
          <p className="text-sm text-neutral-700">
            {accepted.metric}: {accepted.target}
          </p>
          <p className="text-sm text-neutral-700">
            {t("onboarding.goal.deadline", { date: accepted.deadline })}
          </p>
          <p className="text-sm text-neutral-500">{t("onboarding.goal.next")}</p>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center p-6">
      <Card>
        <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
          <h1 className="text-xl font-semibold">{t("onboarding.goal.title")}</h1>
          <Label htmlFor="goal">{t("onboarding.goal.label")}</Label>
          <textarea
            id="goal"
            required
            minLength={3}
            maxLength={2000}
            className={area}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {examples.length > 0 && (
            <p className="text-xs text-neutral-500">
              {t("onboarding.goal.examples")} {examples.join(" · ")}
            </p>
          )}
          {questions.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">
                {t("onboarding.goal.questions", { chef: PERSONA_NAME })}
              </p>
              {questions.map((q, i) => (
                // A repeated question keeps a unique key: its text plus how often it came before.
                <div
                  key={`${q}#${questions.slice(0, i).filter((x) => x === q).length}`}
                  className="flex flex-col gap-1"
                >
                  <Label htmlFor={`answer-${i}`}>{q}</Label>
                  <textarea
                    id={`answer-${i}`}
                    maxLength={500}
                    className={area}
                    value={answers[i] ?? ""}
                    onChange={(e) => {
                      const next = [...answers];
                      next[i] = e.target.value;
                      setAnswers(next);
                    }}
                  />
                </div>
              ))}
            </div>
          )}
          {error !== null && (
            <p role="alert" className="text-sm text-red-700">
              {t(`onboarding.goal.error.${error}`, {
                days: error === "DEADLINE_TOO_FAR" ? RULES.GOAL_MAX_DAYS : RULES.GOAL_MIN_DAYS,
                rounds: RULES.GOAL_CLARIFY_ROUNDS,
              })}
            </p>
          )}
          <p className="text-xs text-neutral-500">{t("onboarding.goal.aiNotice")}</p>
          <div className="flex items-center justify-between gap-2">
            <a className="text-sm text-neutral-600 underline" href="/onboarding">
              {t("onboarding.goal.back")}
            </a>
            <Button type="submit" disabled={busy}>
              {t("onboarding.goal.submit")}
            </Button>
          </div>
        </form>
      </Card>
    </main>
  );
}
