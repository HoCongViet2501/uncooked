import {
  AiUnavailableError,
  type GoalPromptInput,
  type NormalizedGoal,
  type StructuredResult,
} from "@repo/ai";
import { canAskAgain, checkClarifyRound, localDate, validateGoal } from "@repo/core";
import { getPlaybook, latestPlaybook } from "@repo/playbooks";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthVariables } from "../auth";
import type { Draft, OnboardingStore, ProfileStore, StoredGoal } from "../store";

export type OnboardingDeps = {
  store: ProfileStore;
  onboarding: OnboardingStore;
  normalizeGoal: (input: GoalPromptInput) => Promise<StructuredResult<NormalizedGoal>>;
  now: () => string;
};

/** Onboarding progress as the web app sees it (M6a: goal; M6b adds sources and placement). */
export function onboardingView(draft: Draft | null) {
  if (draft === null) return null;
  let goal: Omit<StoredGoal, "source"> | null = null;
  if (draft.goal !== null) {
    const { source: _source, ...rest } = draft.goal;
    goal = rest;
  }
  return {
    contractId: draft.id,
    playbookSlug: draft.playbookSlug,
    step: draft.goal === null ? "goal" : "sources",
    goal,
  };
}

const StartBody = z.strictObject({ playbookSlug: z.string().min(1).max(64) });
const GoalBody = z.strictObject({
  text: z.string().trim().min(3).max(2000),
  answers: z
    .array(z.strictObject({ question: z.string().max(160), answer: z.string().trim().max(500) }))
    .max(9),
  round: z.number().int().min(0),
});

const GOAL_STATUS = {
  DEADLINE_TOO_SOON: 422,
  DEADLINE_TOO_FAR: 422,
  INVALID_DEADLINE: 422,
  GOAL_NEEDS_ANSWERS: 422,
} as const;

/** Plan §7 steps 1–2. Handlers parse, call core or packages/ai, write (rule 2). */
export function onboardingRoutes(deps: OnboardingDeps) {
  return new Hono<{ Variables: AuthVariables }>()
    .post("/start", async (c) => {
      const body = StartBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const playbook = latestPlaybook(body.data.playbookSlug);
      if (playbook === undefined) return c.json({ error: "UNKNOWN_PLAYBOOK" }, 400);
      const userId = c.get("userId");
      if (await deps.store.hasActiveContract(userId))
        return c.json({ error: "CONTRACT_ACTIVE" }, 409);
      const draft = await deps.onboarding.startDraft(userId, playbook.slug, playbook.version);
      return c.json({ onboarding: onboardingView(draft) });
    })
    .post("/goal", async (c) => {
      const body = GoalBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const round = checkClarifyRound(body.data.round);
      if (!round.ok) return c.json({ error: round.code }, 422);
      const userId = c.get("userId");
      const [draft, profile, active] = await Promise.all([
        deps.onboarding.getDraft(userId),
        deps.store.getProfile(userId),
        deps.store.hasActiveContract(userId),
      ]);
      if (active) return c.json({ error: "CONTRACT_ACTIVE" }, 409);
      if (draft === null || profile === null) return c.json({ error: "NO_DRAFT" }, 409);
      // The draft keeps the playbook version it started with, even after a newer one ships.
      const playbook = getPlaybook(draft.playbookSlug, draft.playbookVersion);
      if (playbook === undefined) return c.json({ error: "UNKNOWN_PLAYBOOK" }, 409);
      const now = deps.now();
      const { locale, timezone: tz } = profile;
      let result: StructuredResult<NormalizedGoal>;
      try {
        result = await deps.normalizeGoal({
          text: body.data.text,
          answers: body.data.answers,
          playbook: {
            name: playbook.name[locale],
            role: playbook.role,
            goalTemplates: playbook.goalTemplates.map((t) => ({
              label: t.label[locale],
              metric: t.metric[locale],
              example: t.example[locale],
            })),
          },
          today: localDate(now, tz),
          tz,
          locale,
        });
      } catch (error) {
        if (error instanceof AiUnavailableError) {
          // Model ids and failure reasons only; never prompt or user content.
          console.warn("ai unavailable", { attempts: error.attempts });
          return c.json({ error: "AI_UNAVAILABLE" }, 503);
        }
        throw error;
      }
      const { questions, ...rest } = result.value;
      if (questions.length > 0) {
        // ONB-02: show questions only if the user can still answer them.
        if (!canAskAgain(body.data.round)) return c.json({ error: "CLARIFY_LIMIT" }, 422);
        return c.json({ status: "questions", questions });
      }
      const checked = validateGoal(result.value, { now, tz });
      if (!checked.ok)
        return c.json({ error: checked.code, goal: rest }, GOAL_STATUS[checked.code]);
      const goal = {
        ...rest,
        source: { model: result.model, promptVersion: result.promptVersion },
      };
      const saved = await deps.onboarding.saveGoal(userId, draft.id, goal);
      // The draft was replaced (playbook switched in another tab) while the AI was answering.
      if (!saved) return c.json({ error: "DRAFT_CHANGED" }, 409);
      return c.json({ status: "accepted", goal: rest });
    });
}
