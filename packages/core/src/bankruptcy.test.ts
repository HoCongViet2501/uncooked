import { describe, expect, it } from "vitest";
import { applyBankruptcy, bankruptcyThreshold } from "./bankruptcy";
import { applyVerdict, ledgerBalance, openDebts } from "./debt";
import { activeLockdown } from "./lockdown";
import { daysIn, makeDay, makeSettleState, makeTask } from "./testing";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";

function debts(n: number) {
  return Array.from({ length: n }, (_, i) =>
    makeTask({ isDebt: true, debtSince: `2026-12-0${1 + (i % 6)}`, status: "scheduled" }),
  );
}

describe("bankruptcy", () => {
  it("BANK-01: reaching 3 × quotaRef at settlement cancels all debt and locks for 48h (Vietnam)", () => {
    const day = makeDay("2026-12-07", VN); // quotaRef 2 → threshold 6
    expect(bankruptcyThreshold(day.quotaRef)).toBe(6);
    const state = makeSettleState(day, debts(6));
    const T = day.endsAt;
    const out = applyBankruptcy(state, T);
    expect(out).not.toBeNull();
    if (out === null) return;
    expect(
      out.state.tasks.every((t) => t.status === "cancelled" && t.cancelReason === "bankrupt"),
    ).toBe(true);
    expect(out.state.ledger.filter((e) => e.reason === "bankrupt").map((e) => e.delta)).toEqual([
      -1, -1, -1, -1, -1, -1,
    ]);
    expect(ledgerBalance(out.state.ledger)).toBe(0);
    expect(openDebts(out.state.tasks)).toHaveLength(0);
    expect(out.state.lockdowns).toEqual([
      { kind: "bankrupt", startsAt: T, endsAt: "2026-12-09T17:00:00.000Z" },
    ]);
    expect(out.state.discipline).toEqual([{ kind: "bankruptcy", at: T }]);
    expect(out.state.streak).toEqual({ current: 0, best: 5 });
    expect(out.events).toEqual([
      {
        type: "BANKRUPTCY",
        date: "2026-12-07",
        cancelledTaskIds: state.tasks.map((t) => t.id),
        lockdownEndsAt: "2026-12-09T17:00:00.000Z",
      },
    ]);
  });

  it("BANK-01: the 48h lockdown is exact even across New York DST end", () => {
    const day = makeDay("2026-10-31", NY);
    const out = applyBankruptcy(makeSettleState(day, debts(6)), day.endsAt);
    // T = 2026-11-01T04:00Z; 48 real hours later, not two local midnights later.
    expect(out?.state.lockdowns[0]?.endsAt).toBe("2026-11-03T04:00:00.000Z");
  });

  it("BANK-02: threshold 6 with 5 debts does not bankrupt", () => {
    const day = makeDay("2026-12-07", VN);
    expect(applyBankruptcy(makeSettleState(day, debts(5)), day.endsAt)).toBeNull();
  });

  it("BANK-03: debt reaching the threshold during the day does not bankrupt", () => {
    const failing = makeTask({
      status: "submitted",
      attempts: 2,
      submissions: [
        {
          attemptNo: 1,
          submittedAt: "2026-12-07T10:00:00.000Z",
          verdict: "fail",
          verdictAt: "2026-12-07T10:01:00.000Z",
          verifier: null,
        },
        {
          attemptNo: 2,
          submittedAt: "2026-12-07T11:00:00.000Z",
          verdict: null,
          verdictAt: null,
          verifier: null,
        },
      ],
    });
    const state = makeSettleState(makeDay("2026-12-07", VN), [...debts(5), failing]);
    const out = applyVerdict(
      state,
      {
        taskId: failing.id ?? "",
        attemptNo: 2,
        verdict: "fail",
        verdictAt: "2026-12-07T11:05:00.000Z",
      },
      { days: daysIn(VN) },
    );
    expect(openDebts(out.state.tasks)).toHaveLength(6);
    expect(out.events.map((e) => e.type)).toEqual(["TASK_VARIANT_REQUESTED"]);
  });

  it("BANK-04: the bankrupt lockdown is active for emergency checks until exactly T + 48h", () => {
    const lockdown = {
      kind: "bankrupt" as const,
      startsAt: "2026-12-07T17:00:00.000Z",
      endsAt: "2026-12-09T17:00:00.000Z",
    };
    expect(activeLockdown([lockdown], "2026-12-08T09:00:00.000Z")).toEqual(lockdown);
    expect(activeLockdown([lockdown], "2026-12-09T17:00:00.000Z")).toBeNull();
  });
});
