import { inHalfOpen } from "./time";
import type { DaySnapshot, StreakState, Unlock } from "./types";

export type StreakInput = {
  streak: StreakState;
  quota: number;
  quotaMet: boolean;
  /** Open debt after the settlement's own new debt (rules-spec §7). */
  openDebtAfter: number;
  emergencyInDay: boolean;
  bankrupt: boolean;
};

/** STREAK-01..07. */
export function nextStreak(input: StreakInput): StreakState {
  const { streak, quota, quotaMet, openDebtAfter } = input;
  let current: number;
  if (input.bankrupt || input.emergencyInDay) current = 0;
  else if (quota === 0) current = openDebtAfter > 0 ? 0 : streak.current;
  else current = quotaMet && openDebtAfter === 0 ? streak.current + 1 : 0;
  return { current, best: Math.max(streak.best, current) };
}

/** An emergency unlock granted within [starts_at(D), T(D)). */
export function emergencyInDay(unlocks: Unlock[], day: DaySnapshot): boolean {
  return unlocks.some(
    (u) => u.grantedAt !== null && inHalfOpen(u.grantedAt, day.startsAt, day.endsAt),
  );
}

/** STREAK-06: the streak drops to 0 at the moment an emergency is granted. */
export function streakOnEmergencyGranted(streak: StreakState): StreakState {
  return { ...streak, current: 0 };
}
