import { RULES } from "@repo/config";
import { validateBlocklist } from "./enforcement";
import { isValidWindowTime, type ScheduleError, validateSchedule } from "./quota";
import { err, type Output, ok, type Result } from "./result";
import {
  addDays,
  addHours,
  isBefore,
  localDate,
  localMidnight,
  minutesOfDay,
  settlementInstant,
  toMillis,
} from "./time";
import type {
  ChangeGroup,
  ChangeKind,
  ChangeOp,
  ContractChange,
  ContractTerms,
  CoreEvent,
  Instant,
  ProtectedBlock,
  ScheduleWindow,
} from "./types";

/** Structural equality for JSON-like values (goal, playbook, extra fields). */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  return ka.every((k) => Object.hasOwn(rb, k) && deepEqual(ra[k], rb[k]));
}

const lower = (d: string): string => d.toLowerCase();
const hasDomain = (list: string[], domain: string): boolean =>
  list.some((d) => lower(d) === lower(domain));

/** The field an op writes; a newer request on the same key supersedes older pending ones (Q5c). */
function opKey(op: ChangeOp): string {
  switch (op.op) {
    case "setWindow":
      return `window:${op.window.id}`;
    case "removeWindow":
      return `window:${op.windowId}`;
    case "set":
      return `field:${op.field}`;
    case "setExtra":
      return `extra:${op.key}`;
    case "addDomain":
    case "removeDomain":
      return `domain:${op.list}:${lower(op.domain)}`;
  }
}

function applyOp(terms: ContractTerms, op: ChangeOp): ContractTerms {
  switch (op.op) {
    case "setWindow":
      return {
        ...terms,
        schedule: [...terms.schedule.filter((w) => w.id !== op.window.id), op.window],
      };
    case "removeWindow":
      return { ...terms, schedule: terms.schedule.filter((w) => w.id !== op.windowId) };
    case "set":
      switch (op.field) {
        case "tasksPerHour":
          return { ...terms, tasksPerHour: op.value };
        case "deadline":
          return { ...terms, deadline: op.value };
        case "goal":
          return { ...terms, goal: op.value };
        case "playbook":
          return { ...terms, playbook: op.value };
        case "blockMode":
          return { ...terms, blockMode: op.value };
        case "budgetMin":
          return { ...terms, budgetMin: op.value };
      }
      break;
    case "setExtra": {
      const extra = { ...terms.extra };
      if (op.value === undefined) delete extra[op.key];
      else extra[op.key] = op.value;
      return { ...terms, extra };
    }
    case "addDomain":
      return hasDomain(terms[op.list], op.domain)
        ? terms
        : { ...terms, [op.list]: [...terms[op.list], op.domain] };
    case "removeDomain":
      return { ...terms, [op.list]: terms[op.list].filter((d) => lower(d) !== lower(op.domain)) };
  }
  return terms;
}

/** Op of change `c` is superseded by any later request on the same key made before `c` took effect. */
function superseded(c: ContractChange, op: ChangeOp, changes: ContractChange[]): boolean {
  const key = opKey(op);
  return changes.some(
    (other) =>
      other !== c &&
      isBefore(c.requestedAt, other.requestedAt) &&
      isBefore(other.requestedAt, c.effectiveAt) &&
      other.ops.some((o) => opKey(o) === key),
  );
}

/** TERM-01: what is still to come, without the parts that a newer request replaced. */
export function pendingChanges(changes: ContractChange[], now: Instant): ContractChange[] {
  return changes
    .filter((c) => c.cancelledAt === null && isBefore(now, c.effectiveAt))
    .map((c) => ({ ...c, ops: c.ops.filter((op) => !superseded(c, op, changes)) }))
    .filter((c) => c.ops.length > 0)
    .sort(byEffectiveThenRequested);
}

function byEffectiveThenRequested(a: ContractChange, b: ContractChange): number {
  return (
    toMillis(a.effectiveAt) - toMillis(b.effectiveAt) ||
    toMillis(a.requestedAt) - toMillis(b.requestedAt)
  );
}

/**
 * CHG-11: the contract in force at `at` (or, with `at = null`, once every pending change is in
 * force): base terms plus the ops of uncancelled changes with effective_at ≤ at, skipping
 * superseded ops, in effective order. Ops are idempotent, so a base that already contains applied
 * changes gives the same result.
 */
export function effectiveTerms(
  base: ContractTerms,
  changes: ContractChange[],
  at: Instant | null,
): ContractTerms {
  return changes
    .filter((c) => c.cancelledAt === null && (at === null || !isBefore(at, c.effectiveAt)))
    .sort(byEffectiveThenRequested)
    .reduce(
      (terms, c) =>
        c.ops.reduce((t, op) => (superseded(c, op, changes) ? t : applyOp(t, op)), terms),
      base,
    );
}

function sameDomains(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((d) => hasDomain(b, d));
}

/** Ops that turn `from` into `to`. */
function diff(from: ContractTerms, to: ContractTerms): ChangeOp[] {
  const ops: ChangeOp[] = [];
  for (const w of to.schedule) {
    const old = from.schedule.find((x) => x.id === w.id);
    if (!old || !deepEqual(old, w)) ops.push({ op: "setWindow", window: w });
  }
  for (const w of from.schedule) {
    if (!to.schedule.some((x) => x.id === w.id)) ops.push({ op: "removeWindow", windowId: w.id });
  }
  if (from.tasksPerHour !== to.tasksPerHour)
    ops.push({ op: "set", field: "tasksPerHour", value: to.tasksPerHour });
  if (from.deadline !== to.deadline) ops.push({ op: "set", field: "deadline", value: to.deadline });
  if (!deepEqual(from.goal, to.goal)) ops.push({ op: "set", field: "goal", value: to.goal });
  if (!deepEqual(from.playbook, to.playbook))
    ops.push({ op: "set", field: "playbook", value: to.playbook });
  if (from.blockMode !== to.blockMode)
    ops.push({ op: "set", field: "blockMode", value: to.blockMode });
  if (from.budgetMin !== to.budgetMin)
    ops.push({ op: "set", field: "budgetMin", value: to.budgetMin });
  for (const key of new Set([...Object.keys(from.extra), ...Object.keys(to.extra)])) {
    if (!deepEqual(from.extra[key], to.extra[key]))
      ops.push({ op: "setExtra", key, value: to.extra[key] });
  }
  for (const list of ["blacklist", "whitelist"] as const) {
    if (sameDomains(from[list], to[list])) continue;
    for (const domain of to[list])
      if (!hasDomain(from[list], domain)) ops.push({ op: "addDomain", list, domain });
    for (const domain of from[list])
      if (!hasDomain(to[list], domain)) ops.push({ op: "removeDomain", list, domain });
  }
  return ops;
}

function groupOf(op: ChangeOp): ChangeGroup {
  switch (op.op) {
    case "addDomain":
    case "removeDomain":
      return "blocking";
    case "set":
      return op.field === "blockMode" || op.field === "budgetMin" ? "blocking" : "schedule";
    default:
      return "schedule"; // windows and fields outside the table (CHG-10)
  }
}

/** A window edit is a tighten only on the same weekday with the new range containing the old (Q5b). */
function windowTightens(old: ScheduleWindow | undefined, w: ScheduleWindow): boolean {
  if (old === undefined) return true;
  return (
    old.weekday === w.weekday &&
    minutesOfDay(w.start) <= minutesOfDay(old.start) &&
    minutesOfDay(w.end) >= minutesOfDay(old.end)
  );
}

/** Classification against the contract in force now (§11). Equal counts as a tighten. */
function kindOf(op: ChangeOp, now: ContractTerms): ChangeKind {
  const tighten = (() => {
    switch (op.op) {
      case "setWindow":
        return windowTightens(
          now.schedule.find((w) => w.id === op.window.id),
          op.window,
        );
      case "removeWindow":
        return !now.schedule.some((w) => w.id === op.windowId);
      case "set":
        switch (op.field) {
          case "tasksPerHour":
            return op.value >= now.tasksPerHour;
          case "deadline":
            return op.value <= now.deadline;
          case "budgetMin":
            return op.value <= now.budgetMin;
          case "blockMode":
            return op.value === "whitelist" || op.value === now.blockMode;
          case "goal":
            return deepEqual(op.value, now.goal);
          case "playbook":
            return deepEqual(op.value, now.playbook);
        }
        return false;
      case "setExtra":
        return deepEqual(op.value, now.extra[op.key]);
      case "addDomain":
        return op.list === "blacklist" || hasDomain(now.whitelist, op.domain);
      case "removeDomain":
        return op.list === "whitelist" || !hasDomain(now.blacklist, op.domain);
    }
  })();
  return tighten ? "tighten" : "relax";
}

/** First local midnight at or after `at`. */
function midnightOnOrAfter(at: Instant, tz: string): Instant {
  const date = localDate(at, tz);
  const midnight = localMidnight(date, tz);
  return isBefore(midnight, at) ? localMidnight(addDays(date, 1), tz) : midnight;
}

function effectiveAt(group: ChangeGroup, kind: ChangeKind, now: Instant, tz: string): Instant {
  if (group === "blocking") return kind === "tighten" ? now : addHours(now, RULES.RELAX_COOLDOWN_H);
  if (kind === "tighten") return settlementInstant(localDate(now, tz), tz);
  return midnightOnOrAfter(addHours(now, RULES.RELAX_COOLDOWN_H), tz);
}

export type ChangeInput = {
  base: ContractTerms;
  changes: ContractChange[];
  protectedBlocks: ProtectedBlock[];
  /** The user's current zone (for day boundaries). */
  tz: string;
};

/** Instants at which the effective contract may change from `now` on. */
function changePoints(changes: ContractChange[], now: Instant): Instant[] {
  const later = changes
    .filter((c) => c.cancelledAt === null && isBefore(now, c.effectiveAt))
    .map((c) => c.effectiveAt);
  return [now, ...new Set(later)];
}

type BlocklistError = "BLACKLIST_REQUIRED" | "WHITELIST_REQUIRED" | "DOMAIN_CONFLICT";

const ORDER: [ChangeGroup, ChangeKind][] = [
  ["schedule", "tighten"],
  ["schedule", "relax"],
  ["blocking", "tighten"],
  ["blocking", "relax"],
];

/**
 * CHG-01..03, 06..08, 10: turn the desired contract into change records. The diff is taken against
 * the projected contract (every pending change in force) and each op is classified against the
 * contract in force now. The schedule is validated at every pending change point (R11), the
 * blocklist on the final state.
 */
export function requestChange(
  input: ChangeInput,
  desired: ContractTerms,
  now: Instant,
): Result<Output<ContractChange[]>, ScheduleError | BlocklistError | "NO_CHANGE"> {
  const current = effectiveTerms(input.base, input.changes, now);
  const ops = diff(effectiveTerms(input.base, input.changes, null), desired);
  if (ops.length === 0) return err("NO_CHANGE");
  // CHG-12: a switch to allowed sites only waits until each of those sites is allowed.
  const waits =
    current.blockMode === "blacklist" &&
    desired.whitelist.some((d) => !hasDomain(current.whitelist, d));
  const kindFor = (op: ChangeOp): ChangeKind =>
    waits && op.op === "set" && op.field === "blockMode" && op.value === "whitelist"
      ? "relax"
      : kindOf(op, current);

  const created: ContractChange[] = [];
  const events: CoreEvent[] = [];
  for (const [group, kind] of ORDER) {
    const groupOps = ops.filter((op) => groupOf(op) === group && kindFor(op) === kind);
    if (groupOps.length === 0) continue;
    const at = effectiveAt(group, kind, now, input.tz);
    const immediate = at === now;
    created.push({
      group,
      kind,
      ops: groupOps,
      requestedAt: now,
      effectiveAt: at,
      appliedAt: immediate ? now : null,
      cancelledAt: null,
    });
    events.push(
      immediate
        ? { type: "CHANGE_APPLIED", group, kind }
        : { type: "CHANGE_SCHEDULED", group, kind, effectiveAt: at },
    );
  }

  const all = [...input.changes, ...created];
  const invalid = validateChanges({ ...input, changes: all }, now);
  if (invalid !== null) return err(invalid);
  return ok({ state: all, events });
}

/** R11: the schedule at every pending change point and the final blocklist must be valid. */
function validateChanges(
  input: Omit<ChangeInput, "tz">,
  now: Instant,
): ScheduleError | BlocklistError | null {
  for (const point of changePoints(input.changes, now)) {
    const terms = effectiveTerms(input.base, input.changes, point);
    const schedule = validateSchedule(terms.schedule, input.protectedBlocks);
    if (!schedule.ok) return schedule.code;
  }
  const blocklist = validateBlocklist(effectiveTerms(input.base, input.changes, null));
  return blocklist.ok ? null : blocklist.code;
}

/**
 * CHG-04: cancel a pending relax; tightens cannot be cancelled. The remaining pending changes must
 * still give a valid schedule and blocklist (R11), since later requests may rely on this one.
 */
export function cancelChange(
  input: Omit<ChangeInput, "tz">,
  changeId: string,
  now: Instant,
): Result<
  Output<ContractChange[]>,
  "NOT_FOUND" | "NOT_CANCELLABLE" | "ALREADY_EFFECTIVE" | ScheduleError | BlocklistError
> {
  const change = input.changes.find((c) => c.id === changeId && c.cancelledAt === null);
  if (change === undefined) return err("NOT_FOUND");
  if (change.kind === "tighten") return err("NOT_CANCELLABLE");
  if (!isBefore(now, change.effectiveAt)) return err("ALREADY_EFFECTIVE");
  const changes = input.changes.map((c) => (c === change ? { ...c, cancelledAt: now } : c));
  const invalid = validateChanges({ ...input, changes }, now);
  if (invalid !== null) return err(invalid);
  return ok({ state: changes, events: [] });
}

/** CHG-05: record due changes as applied (the effective contract already includes them). Idempotent. */
export function applyDueChanges(changes: ContractChange[], now: Instant): Output<ContractChange[]> {
  const events: CoreEvent[] = [];
  const state = changes.map((c) => {
    if (c.appliedAt !== null || c.cancelledAt !== null || isBefore(now, c.effectiveAt)) return c;
    events.push({ type: "CHANGE_APPLIED", group: c.group, kind: c.kind });
    return { ...c, appliedAt: now };
  });
  return { state: events.length === 0 ? changes : state, events };
}

function sameBlock(a: ProtectedBlock, b: ProtectedBlock): boolean {
  return a.weekday === b.weekday && a.start === b.start && a.end === b.end;
}

function blockOverlaps(block: ProtectedBlock, w: ScheduleWindow): boolean {
  return (
    block.weekday === w.weekday &&
    minutesOfDay(block.start) < minutesOfDay(w.end) &&
    minutesOfDay(w.start) < minutesOfDay(block.end)
  );
}

/**
 * CHG-09: protected hours apply immediately. New or changed blocks may not overlap a window in
 * force now or at any pending change point.
 */
export function changeProtectedBlocks(
  input: Omit<ChangeInput, "tz">,
  desired: ProtectedBlock[],
  now: Instant,
): Result<Output<ProtectedBlock[]>, "INVALID_TIME" | "OVERLAPS_WINDOW"> {
  const added = desired.filter((b) => !input.protectedBlocks.some((p) => sameBlock(p, b)));
  if (added.some((b) => !isValidWindowTime(b.start, "start") || !isValidWindowTime(b.end, "end")))
    return err("INVALID_TIME");
  for (const point of [...changePoints(input.changes, now), null]) {
    const { schedule } = effectiveTerms(input.base, input.changes, point);
    if (added.some((b) => schedule.some((w) => blockOverlaps(b, w)))) return err("OVERLAPS_WINDOW");
  }
  return ok({
    state: desired,
    events: [{ type: "CHANGE_APPLIED", group: "protected", kind: null }],
  });
}
