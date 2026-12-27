// Public API of @repo/core: pure rule functions (docs/rules-spec.md). No I/O, no clock.
export { type AlertInput, windowAlerts } from "./alerts";
export {
  type AppealContext,
  type AppealResult,
  type AppealState,
  expireAppeals,
  requestAppeal,
  resolveAppeal,
} from "./appeal";
export { applyBankruptcy, bankruptcyThreshold } from "./bankruptcy";
export {
  type Board,
  type BoardItem,
  canAppeal,
  type DayPhase,
  dayBoard,
  dayPhase,
  leftUnsubmitted,
  sessionVoided,
  startBlock,
} from "./board";
export {
  applyDueChanges,
  type ChangeInput,
  cancelChange,
  changeProtectedBlocks,
  effectiveTerms,
  pendingChanges,
  requestChange,
} from "./contract";
export { dayAt, dayFor } from "./days";
export {
  applyVerdict,
  checkStartOrder,
  type DebtState,
  ledgerBalance,
  openDebts,
  type Verdict,
  type VerdictContext,
} from "./debt";
export {
  confirmEmergency,
  type EmergencyState,
  type EmergencyView,
  emergencyView,
  expireUnlocks,
  requestEmergency,
  sameSentence,
} from "./emergency";
export {
  type BlockContract,
  type BlockPolicy,
  blockPolicy,
  computeEnforcement,
  type EnforcementInput,
  isDomainBlocked,
  overlaps,
  tickBudget,
  validateBlocklist,
} from "./enforcement";
export {
  canSend,
  checkAbandonment,
  type ExitState,
  enqueueNotification,
  exitViaUninstall,
  type HeartbeatInput,
  heartbeatGap,
  isConfirmPhrase,
  terminateContract,
  type UninstallInput,
} from "./exit";
export { type ExitFacts, type ExitWork, exitFacts } from "./exit-facts";
export {
  checkFeasibility,
  committedHours,
  type Feasibility,
  type FeasibilityInput,
  remainingEstimate,
  type WorkedDay,
} from "./feasibility";
export {
  acceptedSince,
  aiVerdict,
  appealWon,
  checkCommits,
  checkText,
  codeMatches,
  countWords,
  decideSubmission,
  gaveUp,
  rubricTotal,
  sessionCode,
  type VerifierResult,
  type VerifierResults,
} from "./grading";
export { activeLockdown, cancelLockdown, startLockdown } from "./lockdown";
export {
  type ConfirmedGoal,
  canAskAgain,
  checkClarifyRound,
  confirmGoal,
  type Goal,
  validateGoal,
} from "./onboarding";
export {
  checkPlacementStep,
  LEVELS,
  type Level,
  type PlacementResult,
  type PlacementRun,
  pickProblem,
  placementFromStats,
  placementOpen,
  placementSecondsLeft,
  scorePlacementQuiz,
  shuffleOptions,
  solvedInTime,
} from "./placement";
export {
  buildDaySnapshot,
  type ContractSetup,
  checkPlanMissing,
  completePlan,
  coverNow,
  newDayPlan,
  planAfter,
  type RolloverInput,
  type RolloverState,
  rolloverStep,
  type SnapshotInput,
  startContract,
} from "./plan";
export {
  type Candidate,
  type Difficulty,
  dayToPlan,
  type GivenTask,
  type Offer,
  offerCandidates,
  type PlannerContext,
  type PlannerType,
  planDue,
  planSlots,
  reviewsDue,
  roadmapWeek,
  type TaskPick,
  targetDifficulty,
  templatePicks,
} from "./planner";
export {
  isValidTimezone,
  type Profile,
  type ProfilePatch,
  profileReady,
  validateProfileUpdate,
} from "./profile";
export { answerQuiz, type QuizRun, quizTurn, quizWindowEnd, scoreQuiz } from "./quiz";
export {
  isValidWindowTime,
  quotaForDay,
  quotaRef,
  type ScheduleError,
  tasksForWindow,
  validateSchedule,
} from "./quota";
export { countQuotaMet } from "./quota-met";
export { type Forecast, type WeekInput, type WeekReport, weeklyReport } from "./report";
export {
  cancelRestDay,
  isRestDay,
  type RestInput,
  requestRestDay,
  requestSickDay,
  type SickDayState,
} from "./rest";
export type { Output, Result } from "./result";
export {
  assessPlan,
  checkSchedule,
  checkScheduleStep,
  extendDeadline,
  type PlanAssessment,
  splitOvernight,
  stretchRoadmap,
} from "./schedule-step";
export {
  openSession,
  recordOffTask,
  sessionAllowedDomains,
  sessionEnd,
  sessionLapsesAt,
  sessionLimitMin,
  sessionTick,
  startTask,
  submitTask,
  type WorkState,
} from "./session";
export { canSettle, type SettleInput, settleDay } from "./settle";
export {
  isRepeat,
  type Notice,
  notices,
  type OffTaskReport,
  offTask,
  reportOffTask,
  voidedSince,
} from "./signals";
export {
  buildBlocklist,
  checkBlockingStep,
  checkExtension,
  expandBlocklist,
  type SeenDevice,
  type SignInput,
  signContract,
  studyDomains,
} from "./signing";
export {
  type Enforcement,
  type EnforcementSnapshot,
  enforceAt,
  leisureTab,
  type OpenTab,
  snapshotDays,
} from "./snapshot";
export {
  type ConnectionProvider,
  layoutRoadmap,
  type MissingSource,
  missingSources,
  type OnboardingStep,
  onboardingStep,
  ownershipProven,
  roadmapWeekCount,
  type SourceNeeds,
  type SourceState,
} from "./sources";
export { emergencyInDay, nextStreak, type StreakInput, streakOnEmergencyGranted } from "./streak";
export { editTerms, projectedTerms, type TermsEdit } from "./terms";
export {
  addDays,
  addHours,
  addMillis,
  addMinutes,
  isBefore,
  isValidDate,
  localDate,
  nominalMinutes,
  settlementInstant,
} from "./time";
export { checkTimezoneMismatch, requestTimezoneChange, timezoneAt } from "./timezone";
export type * from "./types";
export { dutyDays, lateStart, watchContract } from "./watchdog";
