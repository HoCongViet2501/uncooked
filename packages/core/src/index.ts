// Public API of @repo/core: pure rule functions (rules-spec v3.1). No I/O, no clock.
export { applyBankruptcy, bankruptcyThreshold } from "./bankruptcy";
export {
  applyVerdict,
  checkStartOrder,
  type DebtState,
  ledgerBalance,
  openDebts,
  type Verdict,
} from "./debt";
export {
  type BlockContract,
  type BlockPolicy,
  blockPolicy,
  computeEnforcement,
  type EnforcementInput,
  expireEmergency,
  isDomainBlocked,
  tickBudget,
  validateBlocklist,
} from "./enforcement";
export { activeLockdown } from "./lockdown";
export {
  buildDaySnapshot,
  checkPlanMissing,
  completePlan,
  newDayPlan,
  planAfter,
  type RolloverInput,
  type RolloverState,
  rolloverStep,
  type SnapshotInput,
} from "./plan";
export {
  quotaForDay,
  quotaRef,
  type ScheduleError,
  tasksForWindow,
  validateSchedule,
} from "./quota";
export { countQuotaMet } from "./quota-met";
export type { Output, Result } from "./result";
export { canSettle, type SettleInput, settleDay } from "./settle";
export { emergencyInDay, nextStreak, type StreakInput, streakOnEmergencyGranted } from "./streak";
export { localDate, settlementInstant } from "./time";
export type * from "./types";
