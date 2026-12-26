import { BLOCK_PRESETS, EXTENSION, PUBLIC_SUFFIXES } from "@repo/config";
import { sameSentence } from "./emergency";
import { type BlockContract, overlaps, validateBlocklist } from "./enforcement";
import { startContract } from "./plan";
import { err, ok, type Result } from "./result";
import { stretchRoadmap } from "./schedule-step";
import { type OnboardingStep, roadmapWeekCount } from "./sources";
import { addMinutes, isBefore } from "./time";
import type { BlockMode, ContractTerms, DayPlanState, Instant } from "./types";

/** ONB-14: the blocklist opens once the schedule is accepted, and stays open for changes. */
export function checkBlockingStep(step: OnboardingStep): Result<undefined, "SCHEDULE_REQUIRED"> {
  return step === "blocking" || step === "sign" ? ok(undefined) : err("SCHEDULE_REQUIRED");
}

type BlocklistError = Extract<ReturnType<typeof validateBlocklist>, { ok: false }>["code"];

/** The presets written out, without any check. The blacklist wins over the whitelist (ENF-19). */
export function expandBlocklist(input: {
  presets: string[];
  custom: string[];
  whitelist: string[];
  blockMode: BlockMode;
}): BlockContract {
  const lists: Record<string, readonly string[]> = BLOCK_PRESETS;
  const presets = input.presets.flatMap((p) => (Object.hasOwn(lists, p) ? (lists[p] ?? []) : []));
  const blacklist = [...new Set([...presets, ...input.custom])];
  const whitelist = input.blockMode === "whitelist" ? input.whitelist : [];
  return {
    blockMode: input.blockMode,
    blacklist,
    whitelist: studyDomains([...new Set(whitelist)], blacklist).open,
  };
}

/** ONB-14: the lists of a contract from the chosen presets and the user's own domains. */
export function buildBlocklist(
  input: { presets: string[]; custom: string[]; whitelist: string[]; blockMode: BlockMode },
  appHosts: string[],
): Result<BlockContract, "UNKNOWN_PRESET" | "INVALID_DOMAIN" | "APP_DOMAIN" | BlocklistError> {
  const lists: Record<string, readonly string[]> = BLOCK_PRESETS;
  if (input.presets.some((p) => !Object.hasOwn(lists, p))) return err("UNKNOWN_PRESET");
  const whitelist = input.blockMode === "whitelist" ? input.whitelist : [];
  const isSuffix = (d: string) => !d.includes(".") || PUBLIC_SUFFIXES.includes(d.toLowerCase());
  if ([...input.custom, ...whitelist].some(isSuffix)) return err("INVALID_DOMAIN");
  if (input.custom.some((d) => appHosts.some((host) => overlaps(host, d))))
    return err("APP_DOMAIN");
  const list: BlockContract = {
    blockMode: input.blockMode,
    blacklist: [...new Set([...input.presets.flatMap((p) => lists[p] ?? []), ...input.custom])],
    whitelist: [...new Set(whitelist)],
  };
  const valid = validateBlocklist(list);
  return valid.ok ? ok(list) : valid;
}

/** ONB-15: the blocklist wins, so only `open` may become a task's allowedDomains. */
export function studyDomains(
  domains: string[],
  blacklist: string[],
): { open: string[]; blocked: string[] } {
  const isBlocked = (domain: string) => blacklist.some((b) => overlaps(b, domain));
  return {
    open: domains.filter((d) => !isBlocked(d)),
    blocked: domains.filter(isBlocked),
  };
}

export type SeenDevice = { incognitoAllowed: boolean; lastSyncAt: Instant | null };

/** ONB-16: one browser that has the extension now, allowed in incognito windows. */
export function checkExtension(
  devices: SeenDevice[],
  now: Instant,
): Result<undefined, "EXTENSION_REQUIRED" | "INCOGNITO_REQUIRED"> {
  const since = addMinutes(now, -EXTENSION.SEEN_MIN);
  const seen = devices.filter((d) => d.lastSyncAt !== null && !isBefore(d.lastSyncAt, since));
  if (seen.length === 0) return err("EXTENSION_REQUIRED");
  return seen.some((d) => d.incognitoAllowed) ? ok(undefined) : err("INCOGNITO_REQUIRED");
}

export type SignInput<T> = {
  /** Computed at signing time, so a plan that became infeasible is back at "schedule" (ONB-12). */
  step: OnboardingStep;
  /** Version of the summary the user read, and of the one that would be signed now. */
  shownVersion: string;
  currentVersion: string;
  typed: string;
  sentence: string;
  roadmap: T[];
  samePhase: (a: T, b: T) => boolean;
  userId: string;
  terms: ContractTerms;
};

/** ONB-17: what signing stores: the roadmap for the weeks left and the plan row of tomorrow. */
export function signContract<T>(
  input: SignInput<T>,
  ctx: { now: Instant; tz: string },
): Result<
  { roadmap: T[]; firstDay: DayPlanState },
  "NOT_READY_TO_SIGN" | "SUMMARY_CHANGED" | "SENTENCE_MISMATCH"
> {
  const weeks = roadmapWeekCount(input.terms.deadline, ctx);
  if (input.step !== "sign" || !weeks.ok) return err("NOT_READY_TO_SIGN");
  if (input.shownVersion !== input.currentVersion) return err("SUMMARY_CHANGED");
  if (!sameSentence(input.typed, input.sentence)) return err("SENTENCE_MISMATCH");
  const setup = {
    userId: input.userId,
    terms: { base: input.terms, changes: [] },
    timezone: { base: ctx.tz, changes: [] },
    restDays: [],
  };
  return ok({
    roadmap: stretchRoadmap(input.roadmap, input.samePhase, weeks.value),
    firstDay: startContract(setup, ctx.now),
  });
}
