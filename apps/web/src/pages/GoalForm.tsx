import { PERSONA_NAME, RULES } from "@repo/config";
import { type FormEvent, useState } from "react";
import { OnboardingFrame } from "../components/frames";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Textarea } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Alert } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";

export type GoalError =
  | "DEADLINE_TOO_SOON"
  | "DEADLINE_TOO_FAR"
  | "INVALID_DEADLINE"
  | "GOAL_INCOMPLETE"
  | "CLARIFY_LIMIT"
  | "AI_LIMIT"
  | "AI_UNAVAILABLE"
  | "UNKNOWN";

type Props = {
  examples: string[];
  /** Open questions from the AI for this round (ONB-02). */
  questions: string[];
  error: GoalError | null;
  /** Resolves true when the request went through; answers are kept for a retry otherwise. */
  onSubmit: (text: string, answers: string[]) => Promise<boolean>;
};

/** Plan §7 step 2: free text in, a measurable goal out; the AI may ask back (ONB-02). */
export function GoalForm({ examples, questions, error, onSubmit }: Props) {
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

  return (
    <OnboardingFrame
      step={2}
      title={t("onboarding.goal.title")}
      back={{ href: "/onboarding", label: t("onboarding.goal.back") }}
    >
      <Card>
        <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
          <Label htmlFor="goal">{t("onboarding.goal.label")}</Label>
          <Textarea
            id="goal"
            required
            minLength={3}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {examples.length > 0 && (
            <p className="text-xs text-muted">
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
                  <Textarea
                    id={`answer-${i}`}
                    maxLength={500}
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
            <Alert>
              {t(`onboarding.goal.error.${error}`, {
                days: error === "DEADLINE_TOO_FAR" ? RULES.GOAL_MAX_DAYS : RULES.GOAL_MIN_DAYS,
                rounds: RULES.GOAL_CLARIFY_ROUNDS,
              })}
            </Alert>
          )}
          <p className="text-xs text-muted">{t("onboarding.goal.aiNotice")}</p>
          <Button type="submit" className="self-end" disabled={busy}>
            {t("onboarding.goal.submit")}
          </Button>
        </form>
      </Card>
    </OnboardingFrame>
  );
}
