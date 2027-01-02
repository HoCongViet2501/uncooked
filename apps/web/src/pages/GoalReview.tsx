import { GOAL_LIMITS, RULES } from "@repo/config";
import { type FormEvent, useState } from "react";
import { OnboardingFrame } from "../components/frames";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input, Textarea } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Alert } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";
import type { ReviewedGoal } from "../lib/api";
import type { GoalError } from "./GoalForm";
import { assumptionLines } from "./goalFlow";

type Props = {
  goal: ReviewedGoal;
  /** Already confirmed once: the user came back to edit it. */
  confirmed: boolean;
  hasRoadmap: boolean;
  error: GoalError | null;
  onConfirm: (goal: ReviewedGoal) => Promise<void>;
  onRewrite: () => void;
};

const FIELDS = [
  { name: "statement", max: GOAL_LIMITS.STATEMENT },
  { name: "metric", max: GOAL_LIMITS.METRIC },
  { name: "target", max: GOAL_LIMITS.TARGET },
] as const;

/** ONB-03: the AI's goal is a proposal; the user corrects it before anything builds on it. */
export function GoalReview({ goal, confirmed, hasRoadmap, error, onConfirm, onRewrite }: Props) {
  const { t } = useI18n();
  const [edited, setEdited] = useState(goal);
  const [assumptions, setAssumptions] = useState(goal.assumptions.join("\n"));
  const [busy, setBusy] = useState(false);
  const parsed = assumptionLines(assumptions);
  const limits = { count: GOAL_LIMITS.ASSUMPTIONS, chars: GOAL_LIMITS.ASSUMPTION };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await onConfirm({ ...edited, assumptions: parsed.lines });
    } finally {
      setBusy(false);
    }
  }

  return (
    <OnboardingFrame
      step={2}
      title={t("onboarding.goal.reviewTitle")}
      hint={t("onboarding.goal.reviewHint")}
    >
      <Card>
        <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
          {FIELDS.map(({ name, max }) => (
            <div key={name} className="flex flex-col gap-1">
              <Label htmlFor={name}>{t(`onboarding.goal.field.${name}`)}</Label>
              <Input
                id={name}
                required
                maxLength={max}
                value={edited[name]}
                onChange={(e) => setEdited({ ...edited, [name]: e.target.value })}
              />
            </div>
          ))}
          <div className="flex flex-col gap-1">
            <Label htmlFor="deadline">{t("onboarding.goal.field.deadline")}</Label>
            <Input
              id="deadline"
              type="date"
              required
              value={edited.deadline}
              onChange={(e) => setEdited({ ...edited, deadline: e.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="assumptions">{t("onboarding.goal.field.assumptions", limits)}</Label>
            <Textarea
              id="assumptions"
              value={assumptions}
              onChange={(e) => setAssumptions(e.target.value)}
            />
            {!parsed.ok && <Alert>{t("onboarding.goal.assumptionsLimit", limits)}</Alert>}
          </div>
          {hasRoadmap && <p className="text-sm text-muted">{t("onboarding.goal.reviewRoadmap")}</p>}
          {error !== null && (
            <Alert>
              {t(`onboarding.goal.error.${error}`, {
                days: error === "DEADLINE_TOO_FAR" ? RULES.GOAL_MAX_DAYS : RULES.GOAL_MIN_DAYS,
                rounds: RULES.GOAL_CLARIFY_ROUNDS,
              })}
            </Alert>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={onRewrite}>
              {t("onboarding.goal.rewrite")}
            </Button>
            <Button type="submit" disabled={busy || !parsed.ok}>
              {t("onboarding.goal.confirm")}
            </Button>
          </div>
          {confirmed && (
            <a
              className="text-muted text-sm underline underline-offset-4 hover:text-ink"
              href="/onboarding/sources"
            >
              {t("onboarding.goal.keep")}
            </a>
          )}
        </form>
      </Card>
    </OnboardingFrame>
  );
}
