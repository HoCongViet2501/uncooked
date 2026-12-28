import type { PlacementPromptInput, StructuredResult } from "@repo/ai";
import { type Locale, PLACEMENT } from "@repo/config";
import {
  checkPlacementStep,
  pickProblem,
  placementFromStats,
  placementOpen,
  placementSecondsLeft,
  scorePlacementQuiz,
  shuffleOptions,
  solvedInTime,
} from "@repo/core";
import {
  LEETCODE_CORE_TAGS,
  LEETCODE_EASY_PROBLEMS,
  type Playbook,
  placementTopics,
} from "@repo/playbooks";
import type { AcceptedSubmission, LeetcodeStats } from "@repo/verifiers";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { type AiCallDeps, mayCallAi } from "../ai-calls";
import type {
  Placement,
  PlacementItems,
  PlacementStore,
  StoredPlacementResult,
} from "../placement-store";
import type { Provenance } from "../sources-store";
import {
  confirmedDraft,
  type DraftDeps,
  type DraftVariables,
  outlined,
  outsideFailure,
  progress,
  type Sources,
} from "./sources";

type Question = { topic: string; question: string; options: string[]; answer: number };
export type PlacementAiInput = Omit<PlacementPromptInput, "topics"> & {
  topics: { title: string; details: string[] }[];
};
export type PlacementDeps = DraftDeps &
  AiCallDeps & {
    placements: PlacementStore;
    now: () => string;
    /** A number in [0, 1). */
    random: () => number;
    writePlacement: (input: PlacementAiInput) => Promise<StructuredResult<Question[]>>;
    leetcodeStats: (username: string) => Promise<LeetcodeStats | null>;
    recentAccepted: (username: string) => Promise<AcceptedSubmission[]>;
  };

const SubmitBody = z.union([
  z.strictObject({
    placementId: z.string().max(64),
    answers: z.array(z.number().int().min(0).max(3).nullable()).max(60),
  }),
  z.strictObject({ placementId: z.string().max(64), giveUp: z.boolean() }),
]);

/** What a playbook's placement runs as; every kind without its own test falls back to a quiz. */
const testKind = (playbook: Playbook): PlacementItems["type"] =>
  playbook.placement.kind === "api_stats" && playbook.connections.includes("leetcode")
    ? "leetcode"
    : "quiz";

/** Topics to test: the chapters of the material, else the playbook's own topics. */
function topicsOf(
  sources: Sources,
  playbook: Playbook,
  locale: Locale,
): { title: string; details: string[] }[] {
  const chapters = outlined(sources.materials).flatMap((m) => m.outline?.chapters ?? []);
  if (chapters.length > 0) return chapters.map((c) => ({ title: c.title, details: c.topics }));
  return placementTopics(playbook.slug, locale);
}

/** Plan §7 step 4 (ONB-07 to ONB-10). Handlers parse, call core, packages/ai or verifiers, write. */
export function placementRoutes(deps: PlacementDeps) {
  type C = Context<{ Variables: DraftVariables }>;

  const loadSources = (c: C) => deps.sources.getSources(c.get("userId"), c.get("draft").id);
  const loadPlacement = (c: C) => deps.placements.getPlacement(c.get("userId"), c.get("draft").id);
  const stepOf = (c: C, sources: Sources) =>
    progress(c.get("draft"), c.get("playbook"), sources).step;

  /** The test without its answers (rule 6), or null if there is none the user can still take. */
  function publicTest({ id, startedAt, items, result }: Placement) {
    const run = { startedAt, minutes: items.minutes };
    if (result !== null) return null;
    const secondsLeft = placementSecondsLeft(run, deps.now());
    if (items.type === "leetcode") return { id, secondsLeft, problem: items.problem };
    if (!placementOpen(run, deps.now())) return null;
    const questions = items.questions.map(({ question, options }) => ({ question, options }));
    return { id, secondsLeft, questions };
  }

  async function view(c: C) {
    const [sources, placement] = await Promise.all([loadSources(c), loadPlacement(c)]);
    const step = stepOf(c, sources);
    if (step !== "placement" && step !== "schedule")
      return c.json({ error: "SOURCES_INCOMPLETE" }, 409);
    const playbook = c.get("playbook");
    const { minutes } = playbook.placement;
    const test = placement === null ? null : publicTest(placement);
    const result = placement?.result ?? null;
    return c.json({
      step,
      kind: testKind(playbook),
      minutes,
      questions: minutes * PLACEMENT.QUESTIONS_PER_MINUTE,
      test,
      /** The last test ran out without being handed in (ONB-08). */
      expired: placement !== null && test === null && result === null,
      result,
    });
  }

  const username = (sources: Sources) =>
    sources.connections.find((x) => x.provider === "leetcode")?.username ?? "";

  /** A new test, not stored yet. Throws when LeetCode or every AI model is down. */
  async function newTest(
    c: C,
    sources: Sources,
  ): Promise<{ items: PlacementItems; source: Provenance | null }> {
    const [draft, playbook] = [c.get("draft"), c.get("playbook")];
    const { locale } = c.get("profile");
    const { minutes } = playbook.placement;
    if (testKind(playbook) === "leetcode") {
      const recent = await deps.recentAccepted(username(sources));
      const slug = pickProblem(
        LEETCODE_EASY_PROBLEMS.map((p) => p.slug),
        recent.map((r) => r.slug),
        deps.random(),
      );
      const problem = LEETCODE_EASY_PROBLEMS.find((p) => p.slug === slug);
      if (problem === undefined) throw new Error("no placement problem");
      return { items: { type: "leetcode", minutes, problem }, source: null };
    }
    const { statement, metric, target } = draft.goal;
    const result = await deps.writePlacement({
      goal: { statement, metric, target },
      playbook: {
        name: playbook.name[locale],
        taskTypes: playbook.taskTypes.map((t) => t.description),
      },
      topics: topicsOf(sources, playbook, locale),
      count: minutes * PLACEMENT.QUESTIONS_PER_MINUTE,
      locale,
    });
    return {
      items: {
        type: "quiz",
        minutes,
        questions: result.value.map((q) => shuffleOptions(q, deps.random)),
      },
      source: { model: result.model, promptVersion: result.promptVersion },
    };
  }

  return new Hono<{ Variables: DraftVariables }>()
    .use("*", confirmedDraft(deps))
    .get("/", view)
    .post("/", async (c) => {
      const [userId, draft] = [c.get("userId"), c.get("draft")];
      const [sources, current] = await Promise.all([loadSources(c), loadPlacement(c)]);
      const allowed = checkPlacementStep(stepOf(c, sources));
      if (!allowed.ok) return c.json({ error: allowed.code }, 409);
      // The other tab handed in between the two reads above.
      if (current !== null && current.result !== null)
        return c.json({ error: "PLACEMENT_DONE" }, 409);
      if (current !== null) {
        // ONB-08: a test that can still be handed in is the test; its clock keeps running.
        if (publicTest(current) !== null) return view(c);
        await deps.placements.discardUnfinished(userId, current.id);
      }
      // The LeetCode test is picked from a list, without AI.
      if (testKind(c.get("playbook")) === "quiz" && !(await mayCallAi(deps, userId)))
        return c.json({ error: "AI_LIMIT" }, 429);
      let test: Awaited<ReturnType<typeof newTest>>;
      try {
        test = await newTest(c, sources);
      } catch (error) {
        return c.json(outsideFailure(error), 503);
      }
      // The AI took seconds: the goal, the playbook or the sources may have changed meanwhile.
      const basis = (s: Sources) =>
        JSON.stringify([topicsOf(s, c.get("playbook"), c.get("profile").locale), username(s)]);
      const changed = async () => {
        const [after, now] = await Promise.all([deps.onboarding.getDraft(userId), loadSources(c)]);
        return (
          after?.id !== draft.id ||
          JSON.stringify(after.goal) !== JSON.stringify(draft.goal) ||
          basis(now) !== basis(sources)
        );
      };
      if (await changed()) return c.json({ error: "DRAFT_CHANGED" }, 409);
      // The clock starts when the user can see the test. False: another tab was faster.
      const created = await deps.placements.createPlacement(userId, draft.id, {
        ...test,
        startedAt: deps.now(),
      });
      if (created && (await changed())) {
        await deps.placements.deletePlacement(userId, draft.id);
        return c.json({ error: "DRAFT_CHANGED" }, 409);
      }
      return view(c);
    })
    .post("/submit", async (c) => {
      const [sources, placement] = await Promise.all([loadSources(c), loadPlacement(c)]);
      const allowed = checkPlacementStep(stepOf(c, sources));
      if (!allowed.ok) return c.json({ error: allowed.code }, 409);
      if (placement === null) return c.json({ error: "NO_PLACEMENT" }, 409);
      const body = SubmitBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      if (body.data.placementId !== placement.id)
        return c.json({ error: "PLACEMENT_CHANGED" }, 409);
      const { items, startedAt } = placement;
      const run = { startedAt, minutes: items.minutes };
      const open = placementOpen(run, deps.now());
      let result: StoredPlacementResult;
      if (items.type === "quiz") {
        if (!("answers" in body.data)) return c.json({ error: "INVALID_BODY" }, 400);
        if (!open) return c.json({ error: "PLACEMENT_EXPIRED" }, 422);
        result = scorePlacementQuiz(items.questions, body.data.answers);
      } else {
        if (!("giveUp" in body.data)) return c.json({ error: "INVALID_BODY" }, 400);
        try {
          const accepted = await deps.recentAccepted(username(sources));
          const solved = solvedInTime(accepted, items.problem.slug, run);
          if (!solved && open && !body.data.giveUp) return c.json({ error: "NOT_SOLVED_YET" }, 422);
          const stats = await deps.leetcodeStats(username(sources));
          if (stats === null) return c.json({ error: "LEETCODE_USER_NOT_FOUND" }, 422);
          const { tagSolved, ...counts } = stats;
          result = {
            ...placementFromStats({
              ...counts,
              tagSolved,
              coreTags: LEETCODE_CORE_TAGS,
              solvedInTime: solved,
            }),
            solvedInTime: solved,
            solved: counts,
          };
        } catch (error) {
          return c.json(outsideFailure(error), 503);
        }
      }
      if (!(await deps.placements.saveResult(c.get("userId"), placement.id, result))) {
        // Another tab was faster, or a changed goal removed this test.
        const done = (await loadPlacement(c))?.result ?? null;
        return c.json({ error: done === null ? "DRAFT_CHANGED" : "PLACEMENT_DONE" }, 409);
      }
      return view(c);
    });
}
