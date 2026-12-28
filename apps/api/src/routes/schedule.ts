import type { FeasibilityPromptInput, HoursEstimate, StructuredResult } from "@repo/ai";
import { SCHEDULE_LIMITS } from "@repo/config";
import {
  assessPlan,
  checkSchedule,
  checkScheduleStep,
  extendDeadline,
  type LocalTime,
  type PlanAssessment,
  roadmapWeekCount,
  stretchRoadmap,
  type Weekday,
} from "@repo/core";
import { type Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { type AiCallDeps, mayCallAi } from "../ai-calls";
import type { PlacementStore } from "../placement-store";
import type { DraftSchedule, ScheduleStore } from "../schedule-store";
import type { RoadmapWeek } from "../sources-store";
import {
  confirmedDraft,
  type DraftDeps,
  type DraftVariables,
  outlined,
  outsideFailure,
  progress,
  type Sources,
} from "./sources";

export type ScheduleDeps = DraftDeps &
  AiCallDeps & {
    placements: PlacementStore;
    schedules: ScheduleStore;
    now: () => string;
    estimateHours: (input: FeasibilityPromptInput) => Promise<StructuredResult<HoursEstimate>>;
  };

/** "HH:mm" shape only; core decides which times are valid (QUOTA-17). */
const Time = z
  .string()
  .regex(/^\d\d:\d\d$/)
  .transform((s) => s as LocalTime);
const Range = z.strictObject({
  weekday: z
    .number()
    .int()
    .min(1)
    .max(7)
    .transform((n) => n as Weekday),
  start: Time,
  end: Time,
});
const ScheduleBody = z.strictObject({
  windows: z.array(Range).max(SCHEDULE_LIMITS.MAX_WINDOWS),
  protectedBlocks: z
    .array(
      Range.extend({
        label: z.string().trim().max(SCHEDULE_LIMITS.MAX_LABEL).nullable(),
      }),
    )
    .max(SCHEDULE_LIMITS.MAX_PROTECTED),
});
const DeadlineBody = z.strictObject({ deadline: z.string().max(10) });

/** ONB-12: the verdict on a saved schedule, or null while the schedule or the estimate is missing. */
export function assessDraft(
  deadline: string,
  { windows, protectedBlocks, estimate }: DraftSchedule,
  ctx: { now: string; tz: string },
): PlanAssessment | null {
  if (windows.length === 0 || estimate === null) return null;
  const result = assessPlan({ estimate, schedule: windows, protectedBlocks, deadline }, ctx);
  return result.ok ? result.value : null;
}

/** ONB-04: step 5 is done once the saved schedule is not rejected. */
export const accepted = (assessment: PlanAssessment | null): boolean =>
  assessment !== null && assessment.verdict !== "reject";

export const samePhase = (a: RoadmapWeek, b: RoadmapWeek) =>
  JSON.stringify([a.title, a.items, a.chapterIds]) ===
  JSON.stringify([b.title, b.items, b.chapterIds]);

/** Plan §7 steps 5 and 6 (ONB-11 to ONB-13). Handlers parse, call core or packages/ai, write. */
export function scheduleRoutes(deps: ScheduleDeps) {
  type Variables = DraftVariables & { sources: Sources };
  type C = Context<{ Variables: Variables }>;

  /** The draft is read again, so a moved deadline shows up. */
  async function view(c: C) {
    const { timezone: tz } = c.get("profile");
    const [current, schedule] = await Promise.all([
      deps.onboarding.getDraft(c.get("userId")),
      deps.schedules.getSchedule(c.get("userId"), c.get("draft").id),
    ]);
    const deadline = current?.goal?.deadline ?? c.get("draft").goal.deadline;
    const assessment = assessDraft(deadline, schedule, { now: deps.now(), tz });
    const { estimate } = schedule;
    return c.json({
      step: progress(c.get("draft"), c.get("playbook"), c.get("sources"), {
        scheduleAccepted: accepted(assessment),
        blockingDone: false,
      }).step,
      timezone: tz,
      tasksPerHour: c.get("playbook").defaults.tasksPerHour,
      deadline,
      windows: schedule.windows.map(({ weekday, start, end }) => ({ weekday, start, end })),
      protectedBlocks: schedule.protectedBlocks,
      estimate:
        estimate === null
          ? null
          : { minHours: estimate.minHours, maxHours: estimate.maxHours, why: estimate.why },
      assessment,
    });
  }

  return new Hono<{ Variables: Variables }>()
    .use("*", confirmedDraft(deps))
    .use(
      "*",
      createMiddleware<{ Variables: Variables }>(async (c, next) => {
        const draft = c.get("draft");
        const sources = await deps.sources.getSources(c.get("userId"), draft.id);
        const open = checkScheduleStep(progress(draft, c.get("playbook"), sources).step);
        if (!open.ok) return c.json({ error: open.code }, 409);
        c.set("sources", sources);
        await next();
      }),
    )
    .get("/", view)
    .put("/", async (c) => {
      const body = ScheduleBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const { windows, protectedBlocks } = body.data;
      const checked = checkSchedule({
        windows: windows.map((w, i) => ({ ...w, id: String(i) })),
        protectedBlocks,
      });
      if (!checked.ok) return c.json({ error: checked.code }, 422);
      const saved = await deps.schedules.saveSchedule(c.get("userId"), c.get("draft").id, {
        windows,
        protectedBlocks: checked.value.protectedBlocks,
      });
      return saved ? view(c) : c.json({ error: "DRAFT_CHANGED" }, 409);
    })
    .post("/estimate", async (c) => {
      const [userId, draft, playbook] = [c.get("userId"), c.get("draft"), c.get("playbook")];
      const load = () => deps.schedules.getSchedule(userId, draft.id);
      const [schedule, placement] = await Promise.all([
        load(),
        deps.placements.getPlacement(userId, draft.id),
      ]);
      if (schedule.windows.length === 0) return c.json({ error: "SCHEDULE_EMPTY" }, 409);
      // ONB-12: one estimate per placement, or the user could retry until a low one comes up.
      if (schedule.estimate !== null) return view(c);
      if (placement === null || placement.result === null)
        return c.json({ error: "DRAFT_CHANGED" }, 409);
      const { locale } = c.get("profile");
      const { statement, metric, target, assumptions } = draft.goal;
      const sources = c.get("sources");
      if (!(await mayCallAi(deps, userId))) return c.json({ error: "AI_LIMIT" }, 429);
      let result: StructuredResult<HoursEstimate>;
      try {
        result = await deps.estimateHours({
          goal: { statement, metric, target, assumptions },
          playbook: {
            name: playbook.name[locale],
            effortModel: playbook.effortModel,
            taskTypes: playbook.taskTypes.map((t) => t.description),
          },
          level: placement.result.level,
          weakAreas: placement.result.weakAreas,
          chapters: outlined(sources.materials).flatMap((m) => m.outline?.chapters ?? []),
          phases: [...new Set(sources.roadmap.map((w) => w.title))],
          locale,
        });
      } catch (error) {
        return c.json(outsideFailure(error), 503);
      }
      const saved = await deps.schedules.saveEstimate(userId, placement.id, {
        ...result.value,
        model: result.model,
        promptVersion: result.promptVersion,
      });
      // Not saved: another tab was first (its estimate counts), or the placement is gone.
      if (!saved && (await load()).estimate === null)
        return c.json({ error: "DRAFT_CHANGED" }, 409);
      return view(c);
    })
    .put("/deadline", async (c) => {
      const body = DeadlineBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const ctx = { now: deps.now(), tz: c.get("profile").timezone };
      const current = c.get("draft").goal.deadline;
      const next = extendDeadline(current, body.data.deadline, ctx);
      if (!next.ok) return c.json({ error: next.code }, 422);
      const total = roadmapWeekCount(next.value, ctx);
      if (!total.ok) return c.json({ error: total.code }, 422);
      const weeks = stretchRoadmap(c.get("sources").roadmap, samePhase, total.value).map(
        (week, weekIndex) => ({ ...week, weekIndex }),
      );
      const moved = await deps.schedules.extendDeadline(
        c.get("userId"),
        c.get("draft").id,
        current,
        next.value,
        weeks,
      );
      return moved ? view(c) : c.json({ error: "DRAFT_CHANGED" }, 409);
    });
}
