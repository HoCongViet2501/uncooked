import { PLANNER } from "@repo/config";
import { fnv1a } from "./hash";
import type { Level } from "./placement";
import { addDays, addMinutes, daysBetween, isBefore, localDate } from "./time";
import type { DayPlanState, DaySnapshot, Instant, LocalDate } from "./types";

export type Difficulty = "easy" | "medium" | "hard";
const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard"];
const DAYS_PER_WEEK = 7;
const TARGET: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };

/** Something real a task can be about: a problem, a model, a repository or a chapter. */
export type Candidate = {
  id: string;
  source: string;
  title: string;
  /** LeetCode tags, or the titles a weak area may name. */
  tags: string[];
  difficulty: Difficulty | null;
  /** For the planner prompt: topics, description. */
  detail: string;
};

export type PlannerType = {
  id: string;
  source: string;
  timeboxMin: [number, number];
  /** Quiz-only task on the user's material: needs a chapter that was worked on (PLAN-08). */
  recall: boolean;
};

/** A task given earlier in this contract. */
export type GivenTask = {
  taskType: string;
  candidateId: string;
  date: LocalDate;
  passedAt: Instant | null;
  failed: boolean;
  /** Took more than twice its timebox. */
  overtime: boolean;
  /** Still to be done, as a task or as debt. */
  open: boolean;
};

export type PlannerContext = {
  date: LocalDate;
  tz: string;
  types: PlannerType[];
  pool: Candidate[];
  history: GivenTask[];
  /** Chapters of the current roadmap week, by candidate id. */
  focus: string[];
  weakAreas: string[];
  level: Level;
  /** Makes equal candidates come in a different order for each user. */
  seed: string;
};

/** A candidate with the task types it may be used for today. */
export type Offer = Candidate & { types: string[] };
export type TaskPick = { taskType: string; candidateId: string; timeboxMin: number };

/** PLAN-12: a window that began this long ago gets no tasks any more. */
export const tooLate = (startsAt: Instant, now: Instant) =>
  isBefore(addMinutes(startsAt, PLANNER.LATE_START_MIN), now);

/**
 * PLAN-12: the day as it can still be worked at `now`. Windows that are well under way get no
 * tasks and the quota shrinks with them: a late plan is never the user's fault.
 */
export function dayToPlan<D extends DaySnapshot>(day: D, now: Instant): D {
  if (!day.windows.some((w) => tooLate(w.startsAt, now))) return day;
  const windows = day.windows.map((w) => (tooLate(w.startsAt, now) ? { ...w, tasks: 0 } : w));
  return { ...day, windows, quota: windows.reduce((sum, w) => sum + w.tasks, 0) };
}

/** PLAN-06: one slot per task of the day, in window order. */
export function planSlots(day: DayPlanState): { windowId: string }[] {
  return day.windows.flatMap((w) => Array.from({ length: w.tasks }, () => ({ windowId: w.id })));
}

/** The entry of a weekly roadmap for a day; the last one goes on if the roadmap is over. */
export function roadmapWeek<T>(weeks: T[], firstDay: LocalDate, date: LocalDate): T | null {
  const index = Math.floor(daysBetween(firstDay, date) / DAYS_PER_WEEK);
  return weeks[Math.min(Math.max(0, index), weeks.length - 1)] ?? null;
}

/** PLAN-09: the difficulty to aim at, one step lower after a bad week. */
export function targetDifficulty(level: Level, history: GivenTask[], date: LocalDate): Difficulty {
  const since = addDays(date, -PLANNER.RESULTS_DAYS);
  const recent = history.filter((t) => t.date >= since && t.date < date);
  const bad = recent.filter((t) => t.failed || t.overtime).length;
  const good = recent.filter((t) => t.passedAt !== null && !t.failed && !t.overtime).length;
  const ease = bad >= PLANNER.BAD_RESULTS_TO_EASE && bad > good ? 1 : 0;
  return DIFFICULTIES[Math.max(0, TARGET[level] - ease)] ?? "easy";
}

/** PLAN-08: solved problems due for review, longest overdue first. */
export function reviewsDue(
  ctx: Pick<PlannerContext, "date" | "tz" | "types" | "history">,
): string[] {
  const reviewed = new Set(
    ctx.types
      .filter((t) => t.source === "leetcode_pool" || t.source === "review_queue")
      .map((t) => t.id),
  );
  const passes = new Map<string, LocalDate[]>();
  const open = new Set(ctx.history.filter((t) => t.open).map((t) => t.candidateId));
  for (const task of ctx.history) {
    if (task.passedAt === null || !reviewed.has(task.taskType) || open.has(task.candidateId))
      continue;
    const on = localDate(task.passedAt, ctx.tz);
    passes.set(task.candidateId, [...(passes.get(task.candidateId) ?? []), on]);
  }
  return [...passes]
    .flatMap(([id, dates]) => {
      const interval = PLANNER.REVIEW_INTERVALS_DAYS[dates.length - 1];
      const last = [...dates].sort().at(-1);
      if (interval === undefined || last === undefined) return [];
      const overdue = daysBetween(last, ctx.date) - interval;
      return overdue < 0 ? [] : [{ id, overdue }];
    })
    .sort((a, b) => b.overdue - a.overdue || (a.id < b.id ? -1 : 1))
    .map((r) => r.id);
}

function compareKeys(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** PLAN-07, PLAN-08: what one task type may use, best first. */
function rank(type: PlannerType, ctx: PlannerContext): Candidate[] {
  const pool = ctx.pool.filter((c) => c.source === type.source);
  if (type.source === "review_queue") {
    return reviewsDue(ctx).flatMap((id) => pool.find((c) => c.id === id) ?? []);
  }
  const uses = new Map<string, number>();
  const worked = new Set<string>();
  for (const t of ctx.history) {
    if (t.taskType === type.id) uses.set(t.candidateId, (uses.get(t.candidateId) ?? 0) + 1);
    if (t.passedAt !== null) worked.add(t.candidateId);
  }
  const target = DIFFICULTIES.indexOf(targetDifficulty(ctx.level, ctx.history, ctx.date));
  const own = type.source === "user_materials";
  const key = (c: Candidate, index: number): number[] => {
    const used = uses.get(c.id) ?? 0;
    const weak = c.tags.some((t) => ctx.weakAreas.includes(t)) ? 0 : 1;
    if (own) return [ctx.focus.includes(c.id) ? 0 : 1, used, weak, index];
    const off = c.difficulty === null ? 0 : Math.abs(DIFFICULTIES.indexOf(c.difficulty) - target);
    return [used, weak, off, fnv1a(`${ctx.seed}|${ctx.date}|${c.id}`)];
  };
  return pool
    .filter((c) => !type.recall || worked.has(c.id))
    .map((c, i) => ({ c, key: key(c, i) }))
    .sort((a, b) => compareKeys(a.key, b.key))
    .map((x) => x.c);
}

/** The candidates offered for a day of `count` tasks, best first (PLAN-07). */
export function offerCandidates(ctx: PlannerContext, count: number): Offer[] {
  const share = Math.max(Math.ceil(PLANNER.OFFERS_MAX / Math.max(1, ctx.types.length)), count);
  const offers = new Map<string, Offer>();
  for (const type of ctx.types) {
    for (const c of rank(type, ctx).slice(0, share)) {
      const key = `${c.source}|${c.id}`;
      const known = offers.get(key);
      if (known) known.types.push(type.id);
      else offers.set(key, { ...c, types: [type.id] });
    }
  }
  return [...offers.values()];
}

const FIVE = 5;
const middle = ([min, max]: [number, number]) =>
  Math.min(max, Math.round((min + max) / 2 / FIVE) * FIVE);

/** PLAN-11: a full day without AI. Empty only if there is no candidate at all. */
export function templatePicks(count: number, offers: Offer[], types: PlannerType[]): TaskPick[] {
  const queues = types
    .map((type) => ({ type, all: offers.filter((o) => o.types.includes(type.id)), next: 0 }))
    .filter((q) => q.all.length > 0);
  const picks: TaskPick[] = [];
  let turn = 0;
  while (picks.length < count && queues.length > 0) {
    const fresh = queues.some((q) => q.next < q.all.length);
    const queue = queues[turn % queues.length];
    turn += 1;
    // Repeat a pair only when every pair was used (PLAN-07).
    if (queue === undefined || (fresh && queue.next >= queue.all.length)) continue;
    const candidate = queue.all[queue.next % queue.all.length];
    queue.next += 1;
    if (candidate === undefined) continue;
    picks.push({
      taskType: queue.type.id,
      candidateId: candidate.id,
      timeboxMin: middle(queue.type.timeboxMin),
    });
  }
  return picks;
}

/** What cron has to do for the open day of a contract now (PLAN-01, PLAN-06, PLAN-11). */
export function planDue(day: DayPlanState, now: Instant): "settle" | "guard" | "plan" | null {
  if (day.settledAt !== null) return null;
  if (!isBefore(now, day.endsAt)) return "settle";
  if (day.plannedAt !== null) return null;
  const first = day.windows[0];
  // Too late to do anything: the day ends as a day off (PLAN-12).
  const last = day.windows.at(-1);
  if (last && tooLate(last.startsAt, now)) return null;
  if (first && !isBefore(now, addMinutes(first.startsAt, -PLANNER.GUARD_LEAD_MIN))) return "guard";
  if (day.planAfter !== null && isBefore(now, day.planAfter)) return null;
  // Nothing to write for a day off, so no AI either.
  return first === undefined ? "guard" : "plan";
}
