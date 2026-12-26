import { describe, expect, it } from "vitest";
import { weeklyReport } from "./report";

const REPORT = {
  week: 49,
  assigned: 14,
  passed: 9,
  percent: 64,
  debts: 2,
  violations: 11,
  leisureMin: 400,
  leisureTasks: 13,
  forecast: { date: "2027-09-14", lateDays: 95 },
};
const vi = (over: object = {}) => weeklyReport("vi", { ...REPORT, ...over });

describe("weekly report", () => {
  it("REP-08: the sentence of plan §14, in both languages", () => {
    expect(vi()).toBe(
      "Tuần 49: 9/14 order chín (64%). Nợ 2. Vi phạm 11. Mất 6h40 = 13 order. Dự báo đạt mục tiêu 14/09/2027, trễ 3 tháng.",
    );
    expect(weeklyReport("en", REPORT)).toBe(
      "Week 49: 9/14 orders cooked (64%). 2 owed. 11 violations. Lost 6h40 = 13 orders. Goal expected on 2027-09-14, 3 months late.",
    );
    expect(
      weeklyReport("en", {
        ...REPORT,
        violations: 1,
        leisureTasks: 1,
        forecast: { date: "2027-09-14", lateDays: 1 },
      }),
    ).toContain("1 violation. Lost 6h40 = 1 order. Goal expected on 2027-09-14, 1 day late.");
  });

  it("REP-05: late, early or on time, in a unit that fits", () => {
    const when = (lateDays: number) =>
      vi({ forecast: { date: "2027-09-14", lateDays } }).split(", ")[1];
    expect([1, 13, 14, 59, 60, -13, -30, -90, 0].map(when)).toEqual([
      "trễ 1 ngày.",
      "trễ 13 ngày.",
      "trễ 2 tuần.",
      "trễ 8 tuần.",
      "trễ 2 tháng.",
      "sớm 13 ngày.",
      "sớm 4 tuần.",
      "sớm 3 tháng.",
      "đúng hạn.",
    ]);
  });

  it("REP-06: no forecast is not mentioned; no date is said", () => {
    expect(vi({ forecast: null })).toMatch(/= 13 order\.$/);
    expect(vi({ forecast: { date: null, lateDays: null } })).toMatch(
      /Với tốc độ này thì không tới mục tiêu\.$/,
    );
  });

  it("REP-02, REP-03: a week without tasks, minutes without an equivalent", () => {
    expect(vi({ assigned: 0, passed: 0, percent: null })).toContain("Tuần 49: không có order nào.");
    expect(vi({ leisureMin: 45, leisureTasks: null })).toContain("Mất 45 phút. ");
    expect(vi({ leisureMin: 20, leisureTasks: 0 })).toContain("Mất 20 phút. ");
    expect(vi({ leisureMin: 0, leisureTasks: 0 })).toContain("Mất 0 phút. ");
    expect(vi({ leisureMin: 60 })).toContain("Mất 1h00 = ");
  });
});
