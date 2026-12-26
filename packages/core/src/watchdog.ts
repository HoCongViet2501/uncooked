import { type AlertInput, windowAlerts } from "./alerts";
import { dayAt } from "./days";
import { checkAbandonment, type ExitState, heartbeatGap } from "./exit";
import type { Output } from "./result";
import type { DayPlanState, DaySnapshot, Instant, LocalDate } from "./types";

type PlannedDay = DaySnapshot & Pick<DayPlanState, "plannedAt">;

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
  // A window without orders is the fault of the planner, so nobody had to be there (EXT-05).
  const days = input.days.filter((d) => d.plannedAt !== null);
  const heartbeats = { lastHeartbeatAt: input.lastHeartbeatAt, days };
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
  if (input.today.plannedAt === null) return null;
  for (const e of windowAlerts(input, now))
    if (e.type === "VIOLATION" && e.kind === "late_start")
      return { date: e.date, windowId: e.windowId };
  return null;
}
