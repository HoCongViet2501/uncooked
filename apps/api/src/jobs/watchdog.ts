import { PLANNER, RULES } from "@repo/config";
import { addHours, addMinutes, watchContract } from "@repo/core";
import { attempt, type WatchDeps } from "./attempt";

/** JOB-03, JOB-04: gaps that still run, and contracts that nobody works under any more. */
export async function watchSilent(deps: WatchDeps): Promise<void> {
  const { store, emit } = deps;
  const now = deps.now();
  const rows = await store.silent(
    now,
    addMinutes(now, -RULES.HEARTBEAT_GAP_VIOLATION_MIN),
    addHours(now, -RULES.ABANDON_GAP_H),
  );
  const found = rows.map((row) => {
    const { signedAt, lastWarningSentAt, lastHeartbeatAt, days } = row;
    const contract = { status: "active" as const, signedAt, lastWarningSentAt };
    const out = watchContract({ contract, discipline: [] }, { lastHeartbeatAt, days }, now);
    return { row, ...out };
  });
  const gaps = found.flatMap(({ row, events }) =>
    events.flatMap((e) =>
      e.type === "VIOLATION" && e.kind === "heartbeat_gap"
        ? [{ userId: row.userId, gapStartedAt: e.gapStartedAt }]
        : [],
    ),
  );
  if (gaps.length > 0)
    await attempt(deps, { kind: "heartbeat-gaps" }, async () => {
      await store.recordGaps(gaps, now);
      return gaps.length;
    });
  const gone = found.filter(({ state }) => state.contract.status === "abandoned");
  for (const { row, events } of gone.slice(0, PLANNER.BATCH.ABANDON)) {
    const { contractId, revision, lastHeartbeatAt } = row;
    await attempt(deps, { contractId, kind: "abandon" }, async () => {
      if (!(await store.abandon(contractId, revision, lastHeartbeatAt, now))) return "changed";
      emit(
        contractId,
        events.filter((e) => e.type !== "VIOLATION"),
      );
      return "abandoned";
    });
  }
}
