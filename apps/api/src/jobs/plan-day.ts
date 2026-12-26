import type { DayPlan, PlanPromptInput } from "@repo/ai";
import { PLANNER } from "@repo/config";
import {
  addDays,
  addMinutes,
  type Candidate,
  checkPlanMissing,
  completePlan,
  dayToPlan,
  effectiveTerms,
  type GivenTask,
  type Instant,
  type Offer,
  offerCandidates,
  type PlannerType,
  planDue,
  planSlots,
  roadmapWeek,
  shuffleOptions,
  studyDomains,
  type TaskPick,
  targetDifficulty,
  templatePicks,
} from "@repo/core";
import {
  FALLBACK_CANDIDATES,
  getPlaybook,
  isRecallType,
  needsSteps,
  type Playbook,
  quizWithPlan,
  type TaskType,
} from "@repo/playbooks";
import { templateTask } from "@repo/voice";
import { type LoadedPlanning, parseGoal, parseLevel } from "./contract-state";
import type { EngineStore, NewTask, PoolSource } from "./engine-store";
import { reasonOf } from "./reason";
import type { JobDeps } from "./settle-day";

/** Asks the models for one day; candidate ids in the answer are the real ones. */
export type WritePlan = (
  input: PlanPromptInput,
) => Promise<{ value: DayPlan; model: string; promptVersion: string }>;
export type PlanDeps = JobDeps & {
  writePlan: WritePlan;
  /** In [0, 1); shuffles quiz options. */
  random: () => number;
};

const MATERIALS = "user_materials";
const RESULTS_MAX = 20;

const isShared = (source: string): source is PoolSource =>
  Object.hasOwn(FALLBACK_CANDIDATES, source);

/** "two-sum" → "Two Sum": a due review whose problem left the pool still needs a name. */
const nameFromSlug = (slug: string) =>
  slug.replace(
    /(^|-)([a-z0-9])/g,
    (_, dash: string, c: string) => `${dash === "" ? "" : " "}${c.toUpperCase()}`,
  );

/** The user's own chapters; without a readable one, the subjects of the roadmap. */
function studyCandidates(planning: LoadedPlanning): Candidate[] {
  const chapters = planning.materials.flatMap((m) =>
    (m.outline?.chapters ?? []).map((c) => ({
      id: c.id,
      source: MATERIALS,
      title: c.title,
      tags: [c.title],
      difficulty: null,
      detail: [m.title, c.pages ? `pages ${c.pages[0]}-${c.pages[1]}` : "", c.topics.join(", ")]
        .filter((s) => s !== "")
        .join("; "),
    })),
  );
  if (chapters.length > 0) return chapters;
  const weeks = new Map(planning.roadmap.map((w) => [w.title, w]));
  return [...weeks.values()].map((w, i) => ({
    id: `phase:${i + 1}`,
    source: MATERIALS,
    title: w.title,
    tags: [w.title],
    difficulty: null,
    detail: w.items.join("; "),
  }));
}

/** What choosing candidates needs; the variant of a failed task uses it too (VER-12). */
export type OfferDeps = Pick<JobDeps, "now" | "log"> & {
  store: Pick<EngineStore, "loadPlanning" | "readPool">;
};

async function loadPool(
  deps: OfferDeps,
  playbook: Playbook,
  planning: LoadedPlanning,
): Promise<Candidate[]> {
  const sources = new Set(playbook.taskTypes.map((t) => t.source));
  const shared = new Set<PoolSource>();
  for (const s of sources) {
    if (s === "review_queue") shared.add("leetcode_pool");
    else if (isShared(s)) shared.add(s);
  }
  const pool: Candidate[] = [];
  for (const source of shared) {
    const rows = await deps.store.readPool(source, deps.now()).catch((error: unknown) => {
      deps.log("pool not read", { source, reason: reasonOf(error) });
      return [];
    });
    const known = rows.length > 0 ? rows : FALLBACK_CANDIDATES[source];
    pool.push(...known.map((r) => ({ ...r, tags: [...r.tags], source })));
  }
  if (sources.has("review_queue")) {
    const problems = new Map(
      pool.filter((c) => c.source === "leetcode_pool").map((c) => [c.id, c]),
    );
    const given = new Set(planning.history.flatMap((t) => t.candidateId ?? []));
    for (const id of given) {
      const blank = { id, title: nameFromSlug(id), tags: [], difficulty: null, detail: "" };
      pool.push({ ...(problems.get(id) ?? blank), source: "review_queue" });
    }
  }
  if (sources.has(MATERIALS)) pool.push(...studyCandidates(planning));
  return pool;
}

const isOpen = (t: LoadedPlanning["history"][number]) =>
  !["passed", "failed", "cancelled"].includes(t.status);

function lastWeek(planning: LoadedPlanning): PlanPromptInput["results"] {
  const since = addDays(planning.day.date, -PLANNER.RESULTS_DAYS);
  return planning.history
    .filter((t) => t.date >= since && t.date < planning.day.date && t.status !== "cancelled")
    .slice(-RESULTS_MAX)
    .map((t) => {
      const passed = t.overtime ? ("overtime" as const) : ("passed" as const);
      const open = t.status === "failed" ? ("failed" as const) : ("unfinished" as const);
      return { title: t.title, outcome: t.status === "passed" ? passed : open };
    });
}

function playbookOf({ slug, version }: { slug: string; version: number }): Playbook {
  const playbook = getPlaybook(slug, version);
  if (playbook === undefined) throw new Error(`Unknown playbook ${slug}@${version}`);
  return playbook;
}

/** The offers for `count` tasks and how a task is built from one; `only`: a single task type. */
async function offersFor(
  deps: OfferDeps,
  planning: LoadedPlanning,
  now: Instant,
  count: number,
  only?: string,
) {
  const { day, locale, setup } = planning;
  const terms = effectiveTerms(setup.terms.base, setup.terms.changes, now);
  const playbook = playbookOf(terms.playbook);
  const taskTypes = new Map(playbook.taskTypes.map((t) => [t.id, t]));
  const types: PlannerType[] = playbook.taskTypes
    .filter((t) => only === undefined || t.id === only)
    .map((t) => ({
      id: t.id,
      source: t.source,
      timeboxMin: t.timeboxMin,
      recall: isRecallType(t),
    }));
  const history: GivenTask[] = planning.history.flatMap((t) =>
    t.candidateId === null
      ? []
      : [{ ...t, candidateId: t.candidateId, failed: t.status === "failed", open: isOpen(t) }],
  );
  const level = parseLevel(terms.extra.level);
  const week = roadmapWeek(planning.roadmap, planning.firstDay, day.date);
  const pool = await loadPool(deps, playbook, planning);
  const weekTitle = week?.title;
  const offers = offerCandidates(
    {
      date: day.date,
      tz: day.tz,
      types,
      pool,
      history,
      focus: [
        ...(week?.chapterIds ?? []),
        ...pool.filter((c) => c.source === MATERIALS && c.title === weekTitle).map((c) => c.id),
      ],
      weakAreas: planning.weakAreas,
      level,
      seed: setup.userId,
    },
    count,
  );

  const domainsOf = (offer: Offer): string[] => {
    if (offer.source !== MATERIALS) return [];
    const own = planning.materials.filter((m) =>
      m.outline?.chapters.some((c) => c.id === offer.id),
    );
    const sites = (own.length > 0 ? own : planning.materials).flatMap((m) => m.domains);
    return studyDomains(sites, terms.blacklist).open;
  };
  const byId = (candidateId: string, taskType: string) =>
    offers.find((o) => o.id === candidateId && o.types.includes(taskType));
  /** The title always comes from here, so it has the real name of the candidate. */
  const text = (offer: Offer, type: TaskType, minutes: number) => {
    const template = templateTask(type.id, offer.title, minutes, locale);
    if (template === null) throw new Error(`No template for ${type.id}`);
    return template;
  };
  /** The parts of a task the model has no say in. */
  const fixed = (offer: Offer, type: TaskType, windowId: string) => ({
    windowId,
    taskType: type.id,
    candidateId: offer.id,
    verify: type.verify,
    allowedDomains: [...new Set([...type.allowedDomains, ...domainsOf(offer)])],
  });

  /** A task without AI (PLAN-11). */
  const fromTemplate = (pick: TaskPick, windowId: string): NewTask => {
    const [offer, type] = [byId(pick.candidateId, pick.taskType), taskTypes.get(pick.taskType)];
    if (offer === undefined || type === undefined) throw new Error("pick with an unknown id");
    return {
      ...fixed(offer, type, windowId),
      ...text(offer, type, pick.timeboxMin),
      timeboxMin: pick.timeboxMin,
      difficulty: offer.difficulty,
      model: null,
      promptVersion: null,
      quiz: null,
    };
  };
  return {
    terms,
    playbook,
    taskTypes,
    types,
    history,
    level,
    week,
    offers,
    byId,
    text,
    fixed,
    fromTemplate,
  };
}

/** Both ways of writing the open day. */
async function prepare(deps: PlanDeps, planning: LoadedPlanning, now: Instant) {
  const { day, locale } = planning;
  const slots = planSlots(day);
  const windowOf = (slot: number) => slots[slot]?.windowId ?? "";
  const {
    terms,
    playbook,
    taskTypes,
    types,
    history,
    level,
    week,
    offers,
    byId,
    text,
    fixed,
    fromTemplate,
  } = await offersFor(deps, planning, now, slots.length);

  async function fromAi(): Promise<NewTask[]> {
    const goal = parseGoal(terms.goal);
    if (goal === null) throw new Error("goal not readable");
    const { value, model, promptVersion } = await deps.writePlan({
      count: slots.length,
      offers,
      types: playbook.taskTypes.map((t) => ({
        id: t.id,
        description: t.description,
        timeboxMin: t.timeboxMin,
        quizQuestions: quizWithPlan(t),
        steps: needsSteps(t),
      })),
      playbook: playbook.name.en,
      goal,
      week: week === null ? null : { title: week.title, objectives: week.items },
      level,
      difficulty: targetDifficulty(level, history, day.date),
      weakAreas: planning.weakAreas,
      results: lastWeek(planning),
      openDebts: planning.history.filter((t) => t.isDebt && isOpen(t)).length,
      locale,
    });
    return value.tasks.map((t, i) => {
      const [offer, type] = [byId(t.candidateId, t.taskType), taskTypes.get(t.taskType)];
      if (offer === undefined || type === undefined) throw new Error("plan with an unknown id");
      const quiz = t.quiz.map((q) => shuffleOptions(q, deps.random));
      return {
        ...fixed(offer, type, windowOf(i)),
        ...text(offer, type, t.timeboxMin),
        why: t.why,
        ...(needsSteps(type) ? { instructions: t.instructions, acceptance: t.acceptance } : {}),
        timeboxMin: t.timeboxMin,
        difficulty: offer.difficulty ?? t.difficulty,
        model,
        promptVersion,
        quiz:
          quiz.length === 0
            ? null
            : {
                items: quiz.map(({ question, options }) => ({ question, options })),
                answers: quiz.map((q) => q.answer),
              },
      };
    });
  }

  const fromTemplates = (): NewTask[] =>
    templatePicks(slots.length, offers, types).map((pick, i) => fromTemplate(pick, windowOf(i)));

  /** A plan never repeats a pair, so with fewer pairs than tasks every model would fail. */
  const enough = offers.reduce((n, o) => n + o.types.length, 0) >= slots.length;
  return { fromAi: enough ? fromAi : null, fromTemplates };
}

/**
 * The task that replaces one failed twice (VER-12): the same type with the next candidate, or null
 * if the playbook has no other one now.
 */
export async function nextOfType(
  deps: OfferDeps,
  contractId: string,
  failed: { taskType: string; candidateId: string | null },
): Promise<NewTask | null> {
  const planning = await deps.store.loadPlanning(contractId);
  if (planning === null) return null;
  const { offers, types, fromTemplate } = await offersFor(
    deps,
    planning,
    deps.now(),
    1,
    failed.taskType,
  );
  const others = offers.filter((o) => o.id !== failed.candidateId);
  const [pick] = templatePicks(1, others, types);
  return pick === undefined ? null : fromTemplate(pick, "");
}

/**
 * Writes the tasks of the open day (PLAN-06 to PLAN-12): the AI if there is time, otherwise and
 * whenever it fails the templates, so a day with a quota always gets its tasks.
 */
export async function planDay(
  deps: PlanDeps,
  contractId: string,
): Promise<"planned" | "changed" | "none"> {
  const planning = await deps.store.loadPlanning(contractId);
  if (planning === null) return "none";
  const now = deps.now();
  const due = planDue(planning.day, now);
  if (due !== "guard" && due !== "plan") return "none";
  const day = dayToPlan(planning.day, now);
  const missing = checkPlanMissing(day, now);
  if (missing.length > 0) deps.emit(contractId, missing);

  // Nobody else works on the day while the AI is asked.
  const until = addMinutes(now, PLANNER.CLAIM_MIN);
  if (due === "plan" && !(await deps.store.claimPlan(contractId, day.date, now, until)))
    return "none";

  let tasks: NewTask[] = [];
  const count = planSlots(day).length;
  if (count > 0) {
    const { fromAi, fromTemplates } = await prepare(deps, { ...planning, day }, now);
    if (due === "plan" && fromAi !== null) {
      try {
        tasks = await fromAi();
      } catch (error) {
        deps.log("plan without AI", { contractId, reason: reasonOf(error) });
      }
    }
    if (tasks.length !== count) tasks = fromTemplates();
    if (tasks.length !== count) throw new Error("No candidate to plan with");
  }

  const plannedAt = deps.now();
  const done = completePlan(day, null, plannedAt);
  if (!done.ok) return "changed";
  const plan = {
    date: day.date,
    quota: planning.day.quota,
    day: { quota: day.quota, windows: day.windows },
    plannedAt,
    tasks,
  };
  if (!(await deps.store.savePlan(contractId, plan))) return "changed";
  deps.emit(contractId, done.value.events);
  return "planned";
}
