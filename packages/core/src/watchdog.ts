import { PLANNER } from "@repo/config";
import { type AlertInput, windowAlerts } from "./alerts";
import { dayAt } from "./days";
import { checkAbandonment, type ExitState, heartbeatGap } from "./exit";
import type { Output } from "./result";
import { addHours, isBefore } from "./time";
import type { DayPlanState, DaySnapshot, Instant, LocalDate } from "./types";

type PlannedDay = DaySnapshot & Pick<DayPlanState, "plannedAt" | "settledAt">;

/**
 * EXT-05, JOB-03: the days with the windows that the user had to be there for. Left out is what was
 * the fault of the system: days without a plan, windows that a late plan dropped (PLAN-12), and days
 * that are settled hours late, because then the system was down.
 */
export function dutyDays<D extends PlannedDay>(days: D[], now: Instant): D[] {
  return days
    .filter(
      (d) =>
        d.plannedAt !== null &&
        !isBefore(addHours(d.endsAt, PLANNER.LATE_SETTLE_H), d.settledAt ?? now),
    )
    .map((d) => ({ ...d, windows: d.windows.filter((w) => w.tasks > 0) }));
}

/**
 * JOB-03 (HB-01 to HB-04): what the hourly watchdog finds about a silent contract. `days` are those
 * since the last heartbeat, or since the signing if there was none.
 */
export function watchContract(
  state: ExitState,
  input: { lastHeartbeatAt: Instant | null; days: PlannedDay[] },
  now: Instant,
): Output<ExitState> {
  if (state.contract.status !== "active") return { state, events: [] };
  const heartbeats = {
    lastHeartbeatAt: input.lastHeartbeatAt,
    days: dutyDays(input.days, now),
  };
  const gap = heartbeatGap(heartbeats, now);
  // After an outage every heartbeat is old. Browsers get time until the days are settled.
  if (dayAt(now, input.days) === null) return { state, events: gap };
  const out = checkAbandonment(state, heartbeats, now);
  return { state: out.state, events: [...gap, ...out.events] };
}

/** JOB-05, SESS-03: the window at `now` that nobody started in time. */
export function lateStart(
  input: AlertInput & { today: PlannedDay },
  now: Instant,
): { date: LocalDate; windowId: string } | null {
  if (dutyDays([input.today], now).length === 0) return null;
  for (const e of windowAlerts(input, now))
    if (e.type === "VIOLATION" && e.kind === "late_start")
      return { date: e.date, windowId: e.windowId };
  return null;
}
