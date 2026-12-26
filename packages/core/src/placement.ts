import { LEETCODE_LEVELS, PLACEMENT } from "@repo/config";
import { err, ok, type Result } from "./result";
import type { OnboardingStep } from "./sources";
import { toMillis } from "./time";
import type { Instant } from "./types";

export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type Level = (typeof LEVELS)[number];
export type PlacementResult = { level: Level; weakAreas: string[] };
export type PlacementRun = { startedAt: Instant; minutes: number };

const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;

/** ONB-07: the test runs at its own step and gives one result. */
export function checkPlacementStep(
  step: OnboardingStep,
): Result<undefined, "SOURCES_INCOMPLETE" | "PLACEMENT_DONE"> {
  if (step === "placement") return ok(undefined);
  return err(step === "goal" || step === "sources" ? "SOURCES_INCOMPLETE" : "PLACEMENT_DONE");
}

/** ONB-08: `now` is within the time limit and its grace period. */
export function placementOpen(run: PlacementRun, now: Instant): boolean {
  const limit = run.minutes * MS_PER_MINUTE + PLACEMENT.GRACE_SECONDS * MS_PER_SECOND;
  return toMillis(now) <= toMillis(run.startedAt) + limit;
}

/** Whole seconds until the time limit, without the grace period; 0 once it has passed. */
export function placementSecondsLeft(run: PlacementRun, now: Instant): number {
  const left = toMillis(run.startedAt) + run.minutes * MS_PER_MINUTE - toMillis(now);
  return Math.max(0, Math.ceil(left / MS_PER_SECOND));
}

/** Names below `limit`, lowest value first; equal values keep their order. */
function weakest(values: [name: string, value: number][], limit: number): string[] {
  return values
    .filter(([, value]) => value < limit)
    .sort((a, b) => a[1] - b[1])
    .slice(0, PLACEMENT.MAX_WEAK_AREAS)
    .map(([name]) => name);
}

/** ONB-09: level and weak topics from a multiple-choice quiz; null or no answer is wrong. */
export function scorePlacementQuiz(
  items: { topic: string; answer: number }[],
  answers: (number | null)[],
): PlacementResult & { correct: number; total: number } {
  const topics = new Map<string, { correct: number; total: number }>();
  let correct = 0;
  items.forEach((item, i) => {
    const topic = topics.get(item.topic) ?? { correct: 0, total: 0 };
    topic.total += 1;
    if (answers[i] === item.answer) {
      topic.correct += 1;
      correct += 1;
    }
    topics.set(item.topic, topic);
  });
  const share = items.length === 0 ? 0 : correct / items.length;
  const level =
    share >= PLACEMENT.ADVANCED_RATIO
      ? "advanced"
      : share >= PLACEMENT.INTERMEDIATE_RATIO
        ? "intermediate"
        : "beginner";
  const shares = [...topics].map(([name, t]): [string, number] => [name, t.correct / t.total]);
  return {
    level,
    weakAreas: weakest(shares, PLACEMENT.WEAK_RATIO),
    correct,
    total: items.length,
  };
}

/**
 * ONB-09: options in random order; models put the correct one first too often. `random` returns
 * numbers in [0, 1).
 */
export function shuffleOptions<T extends { options: string[]; answer: number }>(
  question: T,
  random: () => number,
): T {
  const order = question.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j] as number, order[i] as number];
  }
  return {
    ...question,
    options: order.map((i) => question.options[i] as string),
    answer: order.indexOf(question.answer),
  };
}

/** ONB-10: level and weak tags from LeetCode statistics and one timed problem. */
export function placementFromStats(input: {
  medium: number;
  hard: number;
  /** Solved problems by tag; LeetCode leaves out tags without any. */
  tagSolved: Record<string, number>;
  coreTags: readonly string[];
  solvedInTime: boolean;
}): PlacementResult {
  const reached = (need: { medium: number; hard: number }) =>
    input.medium >= need.medium && input.hard >= need.hard;
  const byStats = reached(LEETCODE_LEVELS.ADVANCED)
    ? 2
    : reached(LEETCODE_LEVELS.INTERMEDIATE)
      ? 1
      : 0;
  const index = Math.max(0, input.solvedInTime ? byStats : byStats - 1);
  const solved = input.coreTags.map((tag): [string, number] => [tag, input.tagSolved[tag] ?? 0]);
  return {
    level: LEVELS[index] ?? "beginner",
    weakAreas: weakest(solved, PLACEMENT.WEAK_TAG_SOLVED),
  };
}

/** ONB-10: an accepted submission of `slug` between the start and the time limit. */
export function solvedInTime(
  accepted: { slug: string; at: Instant }[],
  slug: string,
  run: PlacementRun,
): boolean {
  const start = toMillis(run.startedAt);
  // LeetCode reports whole seconds, so an AC in the starting second may look slightly early.
  const from = Math.floor(start / MS_PER_SECOND) * MS_PER_SECOND;
  const to = start + run.minutes * MS_PER_MINUTE;
  return accepted.some((a) => {
    const at = toMillis(a.at);
    return a.slug === slug && at >= from && at <= to;
  });
}

/** ONB-10: a problem the user has not solved recently; `random` is in [0, 1). */
export function pickProblem<T extends string>(
  pool: readonly T[],
  recent: readonly string[],
  random: number,
): T | undefined {
  const fresh = pool.filter((slug) => !recent.includes(slug));
  const from = fresh.length > 0 ? fresh : pool;
  return from[Math.floor(random * from.length)];
}
