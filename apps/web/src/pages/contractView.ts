import { RULES, TERMS } from "@repo/config";
import { Hostname } from "@repo/playbooks";
import type { UiKey } from "@repo/voice";
import type { ContractView, EditInput, OpView, ScheduleRange, TermsView } from "../lib/api";
import { previewSchedule, type Row, toRanges, toRows } from "./scheduleView";
import { splitDomains } from "./sourcesView";

type Window = TermsView["schedule"][number];
type NewWindow = EditInput["terms"]["schedule"][number];

export type TermsForm = Pick<TermsView, "deadline" | "blockMode"> & {
  windows: Row[];
  /** As typed. */
  tasksPerHour: string;
  budgetMin: string;
  blacklist: string;
  whitelist: string;
};

export function loadTerms(terms: TermsView): TermsForm {
  const { schedule, deadline, blockMode, tasksPerHour, budgetMin, blacklist, whitelist } = terms;
  return {
    windows: toRows(schedule.map((w) => ({ ...w, label: null }))),
    deadline,
    blockMode,
    tasksPerHour: String(tasksPerHour),
    budgetMin: String(budgetMin),
    blacklist: blacklist.join("\n"),
    whitelist: whitelist.join("\n"),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The server has other terms: they win where they changed, edits stay everywhere else. */
export function rebase(form: TermsForm, loaded: TermsView, next: TermsView): TermsForm {
  const [before, after] = [loadTerms(loaded), loadTerms(next)];
  const keep = <K extends keyof TermsForm>(k: K): Pick<TermsForm, K> =>
    ({ [k]: same(before[k], after[k]) ? form[k] : after[k] }) as Pick<TermsForm, K>;
  return {
    ...keep("windows"),
    ...keep("deadline"),
    ...keep("blockMode"),
    ...keep("tasksPerHour"),
    ...keep("budgetMin"),
    ...keep("blacklist"),
    ...keep("whitelist"),
  };
}

/**
 * "www.x.com" would leave x.com itself open, so the www goes. Not from sites that the contract
 * names that way on purpose: the presets keep developers.facebook.com open.
 */
function typedSites(text: string, { edited }: ContractView): string[] {
  const known = [...edited.blacklist, ...edited.whitelist];
  const typed = splitDomains(text).map((host) =>
    known.includes(host) ? host : host.replace(/^www\.(?=.+\.)/, ""),
  );
  return [...new Set(typed)];
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const shared = (a: Omit<ScheduleRange, "label">, b: Omit<ScheduleRange, "label">) =>
  Math.min(minutes(a.end), minutes(b.end)) - Math.max(minutes(a.start), minutes(b.start));

/**
 * Which window each range of the form is. Core compares windows by id: a range that lost its id
 * would come as a new one beside the old one, which stays for another three days.
 */
export function matchWindows(ranges: Omit<ScheduleRange, "label">[], old: Window[]): NewWindow[] {
  const left = [...old];
  const out: NewWindow[] = ranges.map(({ weekday, start, end }) => ({
    id: null,
    weekday,
    start,
    end,
  }));
  const pairs = out
    .flatMap((range) =>
      old
        .filter((w) => w.weekday === range.weekday)
        .map((w) => {
          const same = w.start === range.start && w.end === range.end;
          return { range, w, score: same ? Number.POSITIVE_INFINITY : shared(range, w) };
        }),
    )
    .sort((a, b) => b.score - a.score);
  for (const { range, w } of pairs) {
    if (range.id !== null || !left.includes(w)) continue;
    range.id = w.id;
    left.splice(left.indexOf(w), 1);
  }
  return out;
}

export const editInput = (form: TermsForm, view: ContractView): EditInput => ({
  version: view.version,
  terms: {
    schedule: matchWindows(toRanges(form.windows), view.edited.schedule),
    tasksPerHour: Number(form.tasksPerHour),
    deadline: form.deadline,
    budgetMin: Number(form.budgetMin),
    blockMode: form.blockMode,
    blacklist: typedSites(form.blacklist, view),
    whitelist: typedSites(form.whitelist, view),
  },
});

/** Hours and tasks a week, and the first broken rule while the user edits; the API checks again. */
export function checkForm(form: TermsForm, view: ContractView) {
  const blocks = toRows(view.protectedBlocks);
  const week = previewSchedule(form.windows, blocks, Number(form.tasksPerHour));
  if (week.problem !== null) return week;
  const typed = [...typedSites(form.blacklist, view), ...typedSites(form.whitelist, view)];
  const known = [...view.edited.blacklist, ...view.edited.whitelist];
  const bad = typed.some((d) => !known.includes(d) && !Hostname.safeParse(d).success);
  return bad ? { ...week, problem: { code: "INVALID_DOMAIN" as const, weekday: null } } : week;
}

export const RATES = Array.from(
  { length: (TERMS.TASKS_PER_HOUR_MAX - TERMS.TASKS_PER_HOUR_MIN) / TERMS.TASKS_PER_HOUR_STEP + 1 },
  (_, i) => String(TERMS.TASKS_PER_HOUR_MIN + i * TERMS.TASKS_PER_HOUR_STEP),
);

export type OpLine =
  | { type: "setWindow"; window: Omit<Window, "id"> }
  | { type: "removeWindow"; window: Omit<Window, "id"> | null }
  | { type: "tasksPerHour" | "budgetMin"; value: number }
  | { type: "deadline"; value: string }
  | { type: "mode"; value: TermsView["blockMode"] }
  | {
      type: "addDomain" | "removeDomain";
      list: "blacklist" | "whitelist";
      domains: string[];
    };

/** The ops of a change as lines to read: sites of one kind come together. */
export function opLines(ops: OpView[], view: ContractView): OpLine[] {
  const windows = [...view.edited.schedule, ...view.inForce.schedule];
  const lines: OpLine[] = [];
  for (const op of ops) {
    if (op.op === "setWindow") lines.push({ type: "setWindow", window: op.window });
    else if (op.op === "removeWindow")
      lines.push({
        type: "removeWindow",
        window: windows.find((w) => w.id === op.windowId) ?? null,
      });
    else if (op.op === "set") {
      if (op.field === "deadline") lines.push({ type: "deadline", value: op.value });
      else if (op.field === "blockMode") lines.push({ type: "mode", value: op.value });
      else lines.push({ type: op.field, value: op.value });
    } else {
      const { op: type, list, domain } = op;
      const line = lines.find((l) => l.type === type && "list" in l && l.list === list);
      if (line !== undefined && "domains" in line) line.domains.push(domain);
      else lines.push({ type, list, domains: [domain] });
    }
  }
  return lines;
}

const SCHEDULE_ERRORS = [
  "SCHEDULE_EMPTY",
  "ROW_WITHOUT_DAY",
  "INVALID_TIME",
  "WINDOW_TOO_SHORT",
  "WINDOW_CROSSES_MIDNIGHT",
  "WINDOW_TOO_EARLY",
  "OVERLAPS_PROTECTED",
  "DEADLINE_TOO_SOON",
  "DEADLINE_TOO_FAR",
  "INVALID_DEADLINE",
] as const;
const BLOCKING_ERRORS = [
  "BLACKLIST_REQUIRED",
  "WHITELIST_REQUIRED",
  "DOMAIN_CONFLICT",
  "INVALID_DOMAIN",
  "APP_DOMAIN",
] as const;
/** The form itself is valid when it is sent, so these are about hours that it does not show. */
const HIDDEN_HOURS = ["WINDOWS_OVERLAP", "DAILY_CAP"] as const;
const ERRORS = [
  ...HIDDEN_HOURS,
  "PREVIEW_STALE",
  "WHITELIST_IN_USE",
  "TOO_FAR",
  "INVALID_TIMEZONE",
  "CONTRACT_CHANGED",
  "CHANGE_LIMIT",
  "NO_CHANGE",
  "INVALID_TASKS_PER_HOUR",
  "INVALID_BUDGET",
  "OVERLAPS_WINDOW",
  "NOT_FOUND",
  "NOT_CANCELLABLE",
  "RETROACTIVE",
  "ALREADY_REQUESTED",
  "NOTICE_TOO_SHORT",
  "MONTHLY_LIMIT",
  "NOT_TODAY",
  "ALREADY_LOCKED",
  "INVALID_DURATION",
  "CHANGE_PENDING",
  "TZ_LIMIT",
  "NO_CONTRACT",
  "INVALID_BODY",
] as const;

/** What is wrong with the form as it stands. */
export const formError = (code: string): UiKey =>
  HIDDEN_HOURS.some((e) => e === code)
    ? `onboarding.schedule.error.${code as (typeof HIDDEN_HOURS)[number]}`
    : contractError(code).key;

/** What a refusal of core or the API means, for every page about a signed contract. */
export function contractError(code: string): { key: UiKey; params: Record<string, number> } {
  const schedule = SCHEDULE_ERRORS.find((e) => e === code);
  const blocking = BLOCKING_ERRORS.find((e) => e === code);
  const key: UiKey =
    schedule !== undefined
      ? `onboarding.schedule.error.${schedule}`
      : blocking !== undefined
        ? `onboarding.blocking.error.${blocking}`
        : `contract.error.${ERRORS.find((e) => e === code) ?? "UNKNOWN"}`;
  return {
    key,
    params: {
      max: TERMS.CHANGES_PER_DAY,
      budget: TERMS.BUDGET_MAX_MIN,
      notice: RULES.REST_NOTICE_H,
      zones: RULES.TZ_CHANGES_PER_MONTH,
      days: RULES.REST_HORIZON_DAYS,
    },
  };
}
