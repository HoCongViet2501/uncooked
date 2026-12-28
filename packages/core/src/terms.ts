import { PUBLIC_SUFFIXES, TERMS } from "@repo/config";
import { type ChangeInput, effectiveTerms, requestChange } from "./contract";
import { overlaps } from "./enforcement";
import { checkDeadline } from "./onboarding";
import { err, type Output, type Result } from "./result";
import { addHours, isBefore } from "./time";
import type { ContractChange, ContractTerms, Instant } from "./types";

const DAY_H = 24;

/** The part of a contract that can be edited after signing (TERM-05). */
export type TermsEdit = Pick<
  ContractTerms,
  "schedule" | "tasksPerHour" | "deadline" | "budgetMin" | "blockMode" | "blacklist" | "whitelist"
>;

/** TERM-01: the contract once every pending change is in force; an edit starts from here. */
export const projectedTerms = (input: Pick<ChangeInput, "base" | "changes">): ContractTerms =>
  effectiveTerms(input.base, input.changes, null);

/** ONB-14: "com" or "com.vn" would block half of the web. */
export const isSuffix = (domain: string): boolean =>
  !domain.includes(".") || PUBLIC_SUFFIXES.includes(domain.toLowerCase());

type LimitError = "INVALID_TASKS_PER_HOUR" | "INVALID_BUDGET" | "SCHEDULE_EMPTY";
type EditError =
  | LimitError
  | "INVALID_DOMAIN"
  | "APP_DOMAIN"
  | "CHANGE_LIMIT"
  | "WHITELIST_IN_USE"
  | Extract<ReturnType<typeof checkDeadline>, { ok: false }>["code"]
  | Extract<ReturnType<typeof requestChange>, { ok: false }>["code"];

function limitError(old: ContractTerms, edit: TermsEdit): LimitError | null {
  const { tasksPerHour: rate, budgetMin } = edit;
  if (
    rate !== old.tasksPerHour &&
    !(
      rate >= TERMS.TASKS_PER_HOUR_MIN &&
      rate <= TERMS.TASKS_PER_HOUR_MAX &&
      Number.isInteger(rate / TERMS.TASKS_PER_HOUR_STEP)
    )
  )
    return "INVALID_TASKS_PER_HOUR";
  if (
    budgetMin !== old.budgetMin &&
    !(Number.isInteger(budgetMin) && budgetMin >= 0 && budgetMin <= TERMS.BUDGET_MAX_MIN)
  )
    return "INVALID_BUDGET";
  return edit.schedule.length === 0 ? "SCHEDULE_EMPTY" : null;
}

/** TERM-04, 06, 07: what an edited form stands for, as change records (CHG). */
export function editTerms(
  input: ChangeInput,
  edit: TermsEdit,
  ctx: { appHosts: string[] },
  now: Instant,
): Result<Output<ContractChange[]>, EditError> {
  const since = addHours(now, -DAY_H);
  const recent = input.changes.filter((c) => isBefore(since, c.requestedAt));
  if (recent.length >= TERMS.CHANGES_PER_DAY) return err("CHANGE_LIMIT");
  const old = projectedTerms(input);
  const limit = limitError(old, edit);
  if (limit !== null) return err(limit);
  if (edit.deadline !== old.deadline) {
    const deadline = checkDeadline(edit.deadline, { now, tz: input.tz });
    if (!deadline.ok) return deadline;
  }
  const blocked = edit.blacklist.filter((d) => !old.blacklist.includes(d));
  const opened = edit.whitelist.filter((d) => !old.whitelist.includes(d));
  if ([...blocked, ...opened].some(isSuffix)) return err("INVALID_DOMAIN");
  if (blocked.some((d) => ctx.appHosts.some((host) => overlaps(host, d)))) return err("APP_DOMAIN");
  // Dropping a site is a tighten: at once, while the old mode still holds for up to 72 hours.
  const inForce = effectiveTerms(input.base, input.changes, now);
  const leaving = inForce.blockMode === "whitelist" && edit.blockMode === "blacklist";
  const drops = old.whitelist.some((d) => !edit.whitelist.includes(d));
  if (leaving && drops && old.blockMode === "blacklist") return err("WHITELIST_IN_USE");
  const whitelist = leaving ? [...old.whitelist, ...opened] : edit.whitelist;
  return requestChange(input, { ...old, ...edit, whitelist }, now);
}
