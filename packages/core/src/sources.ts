import { err, ok, type Result } from "./result";
import { daysBetween, localDate } from "./time";
import type { Instant, LocalDate } from "./types";

export type ConnectionProvider = "leetcode" | "github" | "codeforces";

/** What step 3 must collect for a playbook (ONB-04). */
export type SourceNeeds = {
  connections: ConnectionProvider[];
  /** The playbook verifies commits, so the user picks a repo. */
  repo: boolean;
  /** The playbook has tasks built from the user's own material. */
  materials: boolean;
};

export type SourceState = {
  connections: { provider: ConnectionProvider; verified: boolean; repo: string | null }[];
  outlinedMaterials: number;
};

export type MissingSource = ConnectionProvider | "repo" | "materials";
export type OnboardingStep = "goal" | "sources" | "placement" | "schedule" | "blocking" | "sign";

/** ONB-04: what is still missing before a roadmap can be built. */
export function missingSources(needs: SourceNeeds, state: SourceState): MissingSource[] {
  const missing: MissingSource[] = needs.connections.filter(
    (p) => !state.connections.some((c) => c.provider === p && c.verified),
  );
  const hasRepo = state.connections.some(
    (c) => c.provider === "github" && c.verified && c.repo !== null,
  );
  if (needs.repo && !hasRepo) missing.push("repo");
  if (needs.materials && state.outlinedMaterials === 0) missing.push("materials");
  return missing;
}

/** ONB-04: goal, sources (with a roadmap), placement, a feasible schedule, blocking, then signing. */
export function onboardingStep(progress: {
  goalConfirmed: boolean;
  missing: MissingSource[];
  roadmapWeeks: number;
  placementDone: boolean;
  /** Saved and not rejected by the feasibility check (ONB-12). */
  scheduleAccepted: boolean;
  /** Blocklist saved and extension ready (ONB-14, ONB-16). */
  blockingDone: boolean;
}): OnboardingStep {
  if (!progress.goalConfirmed) return "goal";
  if (progress.missing.length > 0 || progress.roadmapWeeks === 0) return "sources";
  if (!progress.placementDone) return "placement";
  if (!progress.scheduleAccepted) return "schedule";
  return progress.blockingDone ? "sign" : "blocking";
}

const DAYS_PER_WEEK = 7;

/** ONB-05: weeks from today's local date to the deadline, rounded up. */
export function roadmapWeekCount(
  deadline: LocalDate,
  ctx: { now: Instant; tz: string },
): Result<number, "DEADLINE_PASSED"> {
  const days = daysBetween(localDate(ctx.now, ctx.tz), deadline);
  return days > 0 ? ok(Math.ceil(days / DAYS_PER_WEEK)) : err("DEADLINE_PASSED");
}

/**
 * ONB-05: one entry per week. The AI's phase lengths are scaled to `totalWeeks` (largest
 * remainder), and every phase keeps at least one week.
 */
export function layoutRoadmap<T extends { weeks: number }>(
  phases: T[],
  totalWeeks: number,
): Result<T[], "INVALID_PHASES"> {
  if (phases.length === 0 || phases.length > totalWeeks || phases.some((p) => p.weeks <= 0))
    return err("INVALID_PHASES");
  const sum = phases.reduce((n, p) => n + p.weeks, 0);
  const parts = phases.map((phase) => {
    const exact = (phase.weeks * totalWeeks) / sum;
    const weeks = Math.max(1, Math.floor(exact));
    return { phase, weeks, gap: exact - weeks };
  });
  let left = totalWeeks - parts.reduce((n, p) => n + p.weeks, 0);
  while (left !== 0) {
    // Too few weeks: give one to the phase furthest below its share. Too many (short phases were
    // raised to one week): take one from the phase furthest above it that can spare a week.
    const pool = left > 0 ? parts : parts.filter((p) => p.weeks > 1);
    const pick = pool.reduce((a, b) => ((left > 0 ? b.gap > a.gap : b.gap < a.gap) ? b : a));
    pick.weeks += Math.sign(left);
    pick.gap -= Math.sign(left);
    left -= Math.sign(left);
  }
  return ok(parts.flatMap((p) => Array.from({ length: p.weeks }, () => p.phase)));
}

/** ONB-06: the profile text carries the code this server issued. */
export function ownershipProven(aboutMe: string | null, code: string): boolean {
  if (aboutMe === null || code === "") return false;
  return aboutMe.toLowerCase().includes(code.toLowerCase());
}
