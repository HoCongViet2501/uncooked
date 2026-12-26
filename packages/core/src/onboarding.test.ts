import { describe, expect, it } from "vitest";
import { canAskAgain, checkClarifyRound, confirmGoal, type Goal, validateGoal } from "./onboarding";

const goal = (deadline: string, questions: string[] = []): Goal => ({
  statement: "Interview ready",
  metric: "medium problems in 35 minutes",
  target: "70%",
  deadline,
  assumptions: [],
  questions,
});
// 2026-12-25T02:00Z is 25/12 09:00 in Vietnam and 24/12 21:00 in New York.
const NOW = "2026-12-25T02:00:00.000Z";
const vn = { now: NOW, tz: "Asia/Ho_Chi_Minh" };
const ny = { now: NOW, tz: "America/New_York" };

describe("onboarding goal", () => {
  it("ONB-01: the deadline must be at least 7 days ahead (Vietnam local date)", () => {
    expect(validateGoal(goal("2027-01-01"), vn)).toEqual({ ok: true, value: goal("2027-01-01") });
    expect(validateGoal(goal("2026-12-31"), vn)).toEqual({ ok: false, code: "DEADLINE_TOO_SOON" });
  });

  it("ONB-01: the local date differs by zone (New York is still on 24/12)", () => {
    expect(validateGoal(goal("2026-12-31"), ny).ok).toBe(true);
    expect(validateGoal(goal("2026-12-30"), ny)).toEqual({ ok: false, code: "DEADLINE_TOO_SOON" });
  });

  it("ONB-01: the deadline may be at most 730 days ahead", () => {
    expect(validateGoal(goal("2028-12-24"), vn).ok).toBe(true);
    expect(validateGoal(goal("2028-12-25"), vn)).toEqual({ ok: false, code: "DEADLINE_TOO_FAR" });
  });

  it("ONB-01: a deadline that is not a calendar date is rejected", () => {
    expect(validateGoal(goal("2027-02-30"), vn)).toEqual({ ok: false, code: "INVALID_DEADLINE" });
    expect(validateGoal(goal("soon"), vn)).toEqual({ ok: false, code: "INVALID_DEADLINE" });
  });

  it("ONB-02: a goal with open questions is not accepted", () => {
    expect(validateGoal(goal("2027-03-01", ["Which language?"]), vn)).toEqual({
      ok: false,
      code: "GOAL_NEEDS_ANSWERS",
    });
  });

  it("ONB-02: up to 3 answered rounds may be sent; a fourth is refused", () => {
    expect(checkClarifyRound(0).ok).toBe(true);
    expect(checkClarifyRound(3).ok).toBe(true);
    expect(checkClarifyRound(4)).toEqual({ ok: false, code: "CLARIFY_LIMIT" });
  });

  it("ONB-02: questions are shown only while another answered round is left", () => {
    expect(canAskAgain(0)).toBe(true);
    expect(canAskAgain(2)).toBe(true);
    expect(canAskAgain(3)).toBe(false);
  });

  it("ONB-03: a confirmed goal is trimmed, complete and passes ONB-01 again", () => {
    const { questions: _q, ...edited } = goal("2027-03-15");
    const r = confirmGoal({ ...edited, target: "  8/10  ", assumptions: [" a ", "  "] }, vn);
    expect(r).toEqual({ ok: true, value: { ...edited, target: "8/10", assumptions: ["a"] } });
    for (const field of ["statement", "metric", "target"] as const) {
      expect(confirmGoal({ ...edited, [field]: "  " }, vn)).toEqual({
        ok: false,
        code: "GOAL_INCOMPLETE",
      });
    }
    expect(confirmGoal({ ...edited, deadline: "2026-12-26" }, vn)).toEqual({
      ok: false,
      code: "DEADLINE_TOO_SOON",
    });
    expect(confirmGoal({ ...edited, deadline: "2026-12-31" }, ny).ok).toBe(true);
    expect(confirmGoal({ ...edited, deadline: "2027-02-30" }, vn)).toEqual({
      ok: false,
      code: "INVALID_DEADLINE",
    });
  });
});
