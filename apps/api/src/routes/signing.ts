import { BLOCKLIST_LIMITS, RULES } from "@repo/config";
import {
  addDays,
  buildBlocklist,
  checkBlockingStep,
  checkExtension,
  type Instant,
  localDate,
  quotaForDay,
  type SeenDevice,
  signContract,
  studyDomains,
  type Weekday,
} from "@repo/core";
import { Hostname } from "@repo/playbooks";
import { commitmentSentence } from "@repo/voice";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { PlacementStore } from "../placement-store";
import type { ScheduleStore } from "../schedule-store";
import { type Blocklist, type SigningStore, savedLists } from "../signing-store";
import { accepted, assessDraft, samePhase } from "./schedule";
import { confirmedDraft, type DraftDeps, type DraftVariables, progress } from "./sources";

export type SigningDeps = DraftDeps & {
  placements: PlacementStore;
  schedules: ScheduleStore;
  signing: SigningStore;
  allowedOrigin: string;
  now: () => string;
};
type C = Context<{ Variables: DraftVariables }>;

const Domain = z.string().trim().toLowerCase().pipe(Hostname);
const unique = (values: string[]) => [...new Set(values)];
const BlocklistBody = z.strictObject({
  blockMode: z.enum(["blacklist", "whitelist"]),
  presets: z.array(z.string().max(20)).max(20).transform(unique),
  custom: z.array(Domain).max(BLOCKLIST_LIMITS.MAX_CUSTOM).transform(unique),
  whitelist: z.array(Domain).max(BLOCKLIST_LIMITS.MAX_WHITELIST).transform(unique),
});
const SignBody = z.strictObject({
  version: z.string().max(64),
  sentence: z.string().max(500),
});

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** ONB-04: step 7 is done with a saved, valid list and a working extension. */
export const blockingDone = (
  blocklist: Blocklist | null,
  devices: SeenDevice[],
  now: Instant,
): boolean => savedLists(blocklist) !== null && checkExtension(devices, now).ok;

/** Everything steps 7 and 8 depend on, read together. */
async function load(deps: SigningDeps, c: C) {
  const [userId, draft, playbook] = [c.get("userId"), c.get("draft"), c.get("playbook")];
  const [sources, schedule, blocklist, devices] = await Promise.all([
    deps.sources.getSources(userId, draft.id),
    deps.schedules.getSchedule(userId, draft.id),
    deps.signing.getBlocklist(userId, draft.id),
    deps.signing.getDevices(userId),
  ]);
  const ctx = { now: deps.now(), tz: c.get("profile").timezone };
  const assessment = assessDraft(draft.goal.deadline, schedule, ctx);
  const { step } = progress(draft, playbook, sources, {
    scheduleAccepted: accepted(assessment),
    blockingDone: blockingDone(blocklist, devices, ctx.now),
  });
  // The app's own addresses must stay reachable (ENF-15).
  const appHosts = [new URL(deps.allowedOrigin).hostname, new URL(c.req.url).hostname];
  const terms = savedLists(blocklist);
  const blockedStudyDomains = unique(
    studyDomains(
      sources.materials.flatMap((m) => m.domains),
      terms?.blacklist ?? [],
    ).blocked,
  );
  return {
    sources,
    schedule,
    blocklist,
    devices,
    ctx,
    assessment,
    step,
    appHosts,
    terms,
    blockedStudyDomains,
  };
}

/** Plan §7 step 7 (ONB-14 to ONB-16). */
export function blockingRoutes(deps: SigningDeps) {
  async function view(c: C) {
    const { step, blocklist, devices, blockedStudyDomains, ctx } = await load(deps, c);
    const open = checkBlockingStep(step);
    if (!open.ok) return c.json({ error: open.code }, 409);
    const extension = checkExtension(devices, ctx.now);
    return c.json({
      step,
      saved: blocklist !== null,
      ...(blocklist ?? { blockMode: "blacklist", presets: [], custom: [], whitelist: [] }),
      blockedStudyDomains,
      extension: extension.ok ? "ready" : extension.code,
    });
  }
  return new Hono<{ Variables: DraftVariables }>()
    .use("*", confirmedDraft(deps))
    .get("/", view)
    .put("/", async (c) => {
      const body = BlocklistBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const { step, appHosts } = await load(deps, c);
      const open = checkBlockingStep(step);
      if (!open.ok) return c.json({ error: open.code }, 409);
      const lists = buildBlocklist(body.data, appHosts);
      if (!lists.ok) return c.json({ error: lists.code }, 422);
      const saved = await deps.signing.saveBlocklist(c.get("userId"), c.get("draft").id, {
        ...body.data,
        whitelist: lists.value.whitelist,
      });
      return saved ? view(c) : c.json({ error: "DRAFT_CHANGED" }, 409);
    });
}

async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Plan §7 step 8 (ONB-17): the summary to read, then the signature. */
export function signRoutes(deps: SigningDeps) {
  /** The summary and what signing needs from the same read; null before this step. */
  async function prepare(c: C) {
    const [loaded, placement] = await Promise.all([
      load(deps, c),
      deps.placements.getPlacement(c.get("userId"), c.get("draft").id),
    ]);
    const { step, schedule, blocklist, terms, assessment, ctx, sources } = loaded;
    const level = placement?.result?.level;
    if (
      step !== "sign" ||
      blocklist === null ||
      terms === null ||
      assessment === null ||
      level === undefined
    )
      return null;
    const { statement, metric, target, deadline, assumptions } = c.get("draft").goal;
    const goal = { statement, metric, target, deadline, assumptions };
    const { tasksPerHour } = c.get("playbook").defaults;
    const { locale } = c.get("profile");
    const summary = {
      goal,
      level,
      phases: unique(sources.roadmap.map((w) => w.title)),
      timezone: ctx.tz,
      firstDay: addDays(localDate(ctx.now, ctx.tz), 1),
      windows: schedule.windows.map(({ weekday, start, end }) => ({ weekday, start, end })),
      protectedBlocks: schedule.protectedBlocks,
      tasksPerWeek: WEEKDAYS.reduce(
        (sum, day) => sum + quotaForDay(schedule.windows, day, tasksPerHour, false),
        0,
      ),
      verdict: assessment.verdict,
      budgetMin: RULES.BUDGET_DEFAULT_MIN,
      blocklist,
      blockedStudyDomains: loaded.blockedStudyDomains,
      sentence: commitmentSentence(locale),
    };
    return {
      summary,
      // The page names the phases only; their weekly objectives count too.
      version: await sha256(JSON.stringify([summary, sources.roadmap])),
      loaded: { ...loaded, blocklist, terms },
      level,
      goal,
      tasksPerHour,
    };
  }

  return new Hono<{ Variables: DraftVariables }>()
    .use("*", confirmedDraft(deps))
    .get("/", async (c) => {
      const ready = await prepare(c);
      if (ready === null) return c.json({ error: "NOT_READY_TO_SIGN" }, 409);
      return c.json({ ...ready.summary, version: ready.version });
    })
    .post("/", async (c) => {
      const body = SignBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const ready = await prepare(c);
      if (ready === null) return c.json({ error: "NOT_READY_TO_SIGN" }, 409);
      const [userId, draft] = [c.get("userId"), c.get("draft")];
      const { summary, loaded, level, goal, tasksPerHour } = ready;
      const { sentence, budgetMin } = summary;
      const signed = signContract(
        {
          step: loaded.step,
          shownVersion: body.data.version,
          currentVersion: ready.version,
          typed: body.data.sentence,
          sentence,
          roadmap: loaded.sources.roadmap,
          samePhase,
          userId,
          terms: {
            ...loaded.terms,
            schedule: loaded.schedule.windows,
            tasksPerHour,
            deadline: goal.deadline,
            goal,
            playbook: { slug: draft.playbookSlug, version: draft.playbookVersion },
            budgetMin,
            extra: { level },
          },
        },
        loaded.ctx,
      );
      if (!signed.ok)
        return c.json({ error: signed.code }, signed.code === "SENTENCE_MISMATCH" ? 422 : 409);
      const stored = await deps.signing.sign(userId, draft.id, {
        read: {
          ...loaded.blocklist,
          deadline: goal.deadline,
          windowIds: loaded.schedule.windows.map((w) => w.id),
        },
        terms: { signedAt: loaded.ctx.now, level, sentence, tasksPerHour, budgetMin },
        weeks: signed.value.roadmap.map((week, weekIndex) => ({ ...week, weekIndex })),
        day: signed.value.firstDay,
      });
      if (stored) return c.json({ contractId: draft.id });
      // A second click or another tab: either the contract exists by now, or its terms changed.
      const active = await deps.store.hasActiveContract(userId);
      return c.json({ error: active ? "CONTRACT_ACTIVE" : "SUMMARY_CHANGED" }, 409);
    });
}
