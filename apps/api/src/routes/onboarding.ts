import type { GoalPromptInput, NormalizedGoal, StructuredResult } from "@repo/ai";
import { GOAL_LIMITS } from "@repo/config";
import { canAskAgain, checkClarifyRound, confirmGoal, localDate, validateGoal } from "@repo/core";
import { getPlaybook, latestPlaybook } from "@repo/playbooks";
import { Hono } from "hono";
import { z } from "zod";
import { type AiCallDeps, mayCallAi } from "../ai-calls";
import type { AuthVariables } from "../auth";
import type { ScheduleStore } from "../schedule-store";
import type { SigningStore } from "../signing-store";
import type { SourcesStore } from "../sources-store";
import type { Draft, OnboardingStore, ProfileStore, StoredGoal } from "../store";
import { accepted, assessDraft } from "./schedule";
import { blockingDone } from "./signing";
import { outsideFailure, progress } from "./sources";

export type OnboardingDeps = AiCallDeps & {
  store: ProfileStore;
  onboarding: OnboardingStore;
  sources: SourcesStore;
  schedules: ScheduleStore;
  signing: SigningStore;
  normalizeGoal: (input: GoalPromptInput) => Promise<StructuredResult<NormalizedGoal>>;
  now: () => string;
};

type GoalView = Omit<StoredGoal, "source" | "confirmed">;

/** Onboarding progress as the web app sees it: the step (ONB-04) and the goal to review. */
export async function onboardingView(
  deps: Pick<OnboardingDeps, "sources" | "schedules" | "signing" | "now">,
  userId: string,
  draft: Draft | null,
  tz: string,
) {
  if (draft === null) return null;
  let goal: GoalView | null = null;
  let step = "goal";
  if (draft.goal !== null) {
    const { source: _source, confirmed, ...rest } = draft.goal;
    goal = rest;
    const playbook = getPlaybook(draft.playbookSlug, draft.playbookVersion);
    if (confirmed && playbook !== undefined) {
      const [sources, schedule, blocklist, devices] = await Promise.all([
        deps.sources.getSources(userId, draft.id),
        deps.schedules.getSchedule(userId, draft.id),
        deps.signing.getBlocklist(userId, draft.id),
        deps.signing.getDevices(userId),
      ]);
      const now = deps.now();
      const assessment = assessDraft(goal.deadline, schedule, { now, tz });
      step = progress(draft, playbook, sources, {
        scheduleAccepted: accepted(assessment),
        blockingDone: blockingDone(blocklist, devices, now),
      }).step;
    }
  }
  return {
    contractId: draft.id,
    playbookSlug: draft.playbookSlug,
    step,
    goal,
    goalConfirmed: draft.goal?.confirmed ?? false,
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

/** The user's reviewed goal; same length limits as the AI output. Core checks the rest (ONB-03). */
const ConfirmBody = z.strictObject({
  statement: z.string().max(GOAL_LIMITS.STATEMENT),
  metric: z.string().max(GOAL_LIMITS.METRIC),
  target: z.string().max(GOAL_LIMITS.TARGET),
  deadline: z.string().max(10),
  assumptions: z.array(z.string().max(GOAL_LIMITS.ASSUMPTION)).max(GOAL_LIMITS.ASSUMPTIONS),
});

/** Plan §7 step 2 (goal) and the playbook choice. Handlers parse, call core or packages/ai, write (rule 2). */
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
      const tz = (await deps.store.getProfile(userId))?.timezone ?? "UTC";
      return c.json({ onboarding: await onboardingView(deps, userId, draft, tz) });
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
      if (!(await mayCallAi(deps, userId))) return c.json({ error: "AI_LIMIT" }, 429);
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
        return c.json(outsideFailure(error), 503);
      }
      const { questions, ...rest } = result.value;
      if (questions.length > 0) {
        // ONB-02: show questions only if the user can still answer them.
        if (!canAskAgain(body.data.round)) return c.json({ error: "CLARIFY_LIMIT" }, 422);
        return c.json({ status: "questions", questions });
      }
      const checked = validateGoal(result.value, { now, tz });
      if (!checked.ok) return c.json({ error: checked.code, goal: rest }, 422);
      const goal = {
        ...rest,
        confirmed: false,
        source: { model: result.model, promptVersion: result.promptVersion },
      };
      const saved = await deps.onboarding.saveGoal(userId, draft.id, goal);
      // The draft was replaced (playbook switched in another tab) while the AI was answering.
      if (!saved) return c.json({ error: "DRAFT_CHANGED" }, 409);
      return c.json({ status: "review", goal: rest });
    })
    .put("/goal", async (c) => {
      const body = ConfirmBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const userId = c.get("userId");
      const [draft, profile, active] = await Promise.all([
        deps.onboarding.getDraft(userId),
        deps.store.getProfile(userId),
        deps.store.hasActiveContract(userId),
      ]);
      if (active) return c.json({ error: "CONTRACT_ACTIVE" }, 409);
      if (draft === null || profile === null) return c.json({ error: "NO_DRAFT" }, 409);
      if (draft.goal === null) return c.json({ error: "NO_GOAL" }, 409);
      const checked = confirmGoal(body.data, { now: deps.now(), tz: profile.timezone });
      if (!checked.ok) return c.json({ error: checked.code }, 422);
      const saved = await deps.onboarding.saveGoal(userId, draft.id, {
        ...checked.value,
        confirmed: true,
        source: draft.goal.source,
      });
      if (!saved) return c.json({ error: "DRAFT_CHANGED" }, 409);
      return c.json({ goal: checked.value });
    });
}
