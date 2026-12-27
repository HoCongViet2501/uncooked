import { latestPlaybook } from "@repo/playbooks";
import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { withoutDraft } from "../auth/routing";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError } from "../lib/api";
import { type GoalError, GoalForm } from "../pages/GoalForm";
import { GoalReview } from "../pages/GoalReview";
import { nextGoalRequest, type QA } from "../pages/goalFlow";
import { pageOpen } from "../pages/sourcesView";

const KNOWN: GoalError[] = [
  "DEADLINE_TOO_SOON",
  "DEADLINE_TOO_FAR",
  "INVALID_DEADLINE",
  "GOAL_INCOMPLETE",
  "CLARIFY_LIMIT",
  "AI_LIMIT",
  "AI_UNAVAILABLE",
];
const goalError = (e: unknown): GoalError =>
  (e instanceof ApiError ? KNOWN.find((k) => k === e.code) : undefined) ?? "UNKNOWN";

function Goal() {
  const { api } = useServices();
  const { me, refreshMe } = useAuth();
  const { locale } = useI18n();
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<string[]>([]);
  const [history, setHistory] = useState<QA[]>([]);
  const [round, setRound] = useState(0);
  const [error, setError] = useState<GoalError | null>(null);
  const [rewriting, setRewriting] = useState(false);

  function restart() {
    setHistory([]);
    setQuestions([]);
    setRound(0);
  }

  const draft = me?.onboarding;
  if (!draft) return <Navigate to={withoutDraft(me)} replace />;

  if (draft.goal && !rewriting) {
    return (
      <GoalReview
        // A new proposal starts a fresh form.
        key={JSON.stringify(draft.goal)}
        goal={draft.goal}
        confirmed={draft.goalConfirmed}
        hasRoadmap={pageOpen(draft.step, "/onboarding/placement")}
        error={error}
        onConfirm={async (goal) => {
          setError(null);
          try {
            await api.confirmGoal(goal);
          } catch (e) {
            setError(goalError(e));
            return;
          }
          await refreshMe();
          await navigate({ to: "/onboarding/sources" });
        }}
        onRewrite={() => {
          setError(null);
          setRewriting(true);
        }}
      />
    );
  }

  const examples =
    latestPlaybook(draft.playbookSlug)?.goalTemplates.map((g) => g.example[locale]) ?? [];
  return (
    <GoalForm
      examples={examples}
      questions={questions}
      error={error}
      onSubmit={async (text, answers) => {
        setError(null);
        const request = nextGoalRequest({ text, history, questions, answers, round });
        try {
          const res = await api.submitGoal(request);
          if (res.status === "questions") {
            setHistory(request.answers);
            setQuestions(res.questions);
            setRound(request.round);
          } else {
            await refreshMe();
            restart();
            setRewriting(false);
          }
          return true;
        } catch (e) {
          const code = goalError(e);
          setError(code);
          if (code !== "CLARIFY_LIMIT") return false;
          restart();
          return true;
        }
      }}
    />
  );
}

export const Route = createFileRoute("/onboarding/goal")({ component: Goal });
