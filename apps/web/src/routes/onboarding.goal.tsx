import { latestPlaybook } from "@repo/playbooks";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { type AcceptedGoal, ApiError } from "../lib/api";
import { type GoalError, GoalForm } from "../pages/GoalForm";
import { nextGoalRequest, type QA } from "../pages/goalFlow";

const KNOWN: GoalError[] = [
  "DEADLINE_TOO_SOON",
  "DEADLINE_TOO_FAR",
  "INVALID_DEADLINE",
  "CLARIFY_LIMIT",
  "AI_UNAVAILABLE",
];

function Goal() {
  const { api } = useServices();
  const { me, refreshMe } = useAuth();
  const { locale } = useI18n();
  const [questions, setQuestions] = useState<string[]>([]);
  const [history, setHistory] = useState<QA[]>([]);
  const [round, setRound] = useState(0);
  const [error, setError] = useState<GoalError | null>(null);
  const [accepted, setAccepted] = useState<AcceptedGoal | null>(null);

  const draft = me?.onboarding;
  if (!draft) return <Navigate to="/onboarding" replace />;
  const examples =
    latestPlaybook(draft.playbookSlug)?.goalTemplates.map((g) => g.example[locale]) ?? [];

  return (
    <GoalForm
      examples={examples}
      questions={questions}
      error={error}
      accepted={accepted ?? draft.goal ?? null}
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
            setAccepted(res.goal);
            await refreshMe();
          }
          return true;
        } catch (e) {
          const code = e instanceof ApiError ? KNOWN.find((k) => k === e.code) : undefined;
          setError(code ?? "UNKNOWN");
          if (code === "CLARIFY_LIMIT") {
            setHistory([]);
            setQuestions([]);
            setRound(0);
            return true;
          }
          return false;
        }
      }}
    />
  );
}

export const Route = createFileRoute("/onboarding/goal")({ component: Goal });
