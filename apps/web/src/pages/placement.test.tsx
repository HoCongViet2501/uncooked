import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import type { PlacementView } from "../lib/api";
import { PlacementPage } from "./PlacementPage";
import {
  formatClock,
  latestAnswers,
  saveAnswers,
  secondsUntil,
  shouldHandIn,
  shownError,
} from "./placementView";

const base: PlacementView = {
  step: "placement",
  kind: "quiz",
  minutes: 15,
  questions: 15,
  test: null,
  expired: false,
  result: null,
};
const render = (view: Partial<PlacementView>, locale: "vi" | "en" = "vi") =>
  renderToString(
    <I18nProvider initialLocale={locale}>
      <PlacementPage
        view={{ ...base, ...view }}
        receivedAt={0}
        now={() => 0}
        onStart={async () => {}}
        onSubmit={async () => {}}
      />
    </I18nProvider>,
  ).replaceAll("<!-- -->", "");

describe("placement page", () => {
  it("ONB-08: says the number of questions and the limit before the clock starts", () => {
    const html = render({});
    expect(html).toContain("15 câu");
    expect(html).toContain("15 phút");
    expect(html).toContain("Bắt đầu");
    expect(html).not.toContain('role="timer"');
  });

  it("shows every question with its options, the clock and what is still blank", () => {
    const html = render({
      test: {
        id: "p1",
        secondsLeft: 899,
        questions: [
          { question: "Đạo hàm của x²?", options: ["2x", "x", "2", "x²"] },
          { question: "Giới hạn của 1/n?", options: ["0", "1", "2", "3"] },
        ],
      },
    });
    expect(html).toContain("Đạo hàm của x²?");
    expect(html).toContain("Giới hạn của 1/n?");
    expect(html.match(/type="radio"/g)).toHaveLength(8);
    expect(html).toContain("14:59");
    expect(html).toContain("2 câu còn trống");
  });

  it("ONB-10: gives the LeetCode problem with its link, and a way to give up", () => {
    const html = render({
      kind: "leetcode",
      test: { id: "p1", secondsLeft: 600, problem: { slug: "two-sum", title: "Two Sum" } },
    });
    expect(html).toContain("https://leetcode.com/problems/two-sum/");
    expect(html).toContain("10:00");
    expect(html).toContain("Không giải được");
  });

  it("ONB-10: once time is up only the final check is left", () => {
    const html = render({
      kind: "leetcode",
      test: { id: "p1", secondsLeft: 0, problem: { slug: "two-sum", title: "Two Sum" } },
    });
    expect(html).toContain("Hết giờ");
    expect(html).not.toContain("Không giải được");
  });

  it("ONB-09: shows the level, the score and the weak areas", () => {
    const html = render({
      step: "schedule",
      result: { level: "intermediate", weakAreas: ["Tích phân"], correct: 9, total: 15 },
    });
    expect(html).toContain("Trung cấp");
    expect(html).toContain("9/15");
    expect(html).toContain("Tích phân");
    expect(html).not.toContain("Bắt đầu");
  });

  it("ONB-10: the LeetCode result shows solved counts and readable tags", () => {
    const result = {
      level: "beginner" as const,
      weakAreas: ["two-pointers"],
      solvedInTime: false,
      solved: { easy: 60, medium: 40, hard: 2 },
    };
    const html = render({ kind: "leetcode", step: "schedule", result }, "en");
    expect(html).toContain("two pointers");
    expect(html).toContain("60 easy, 40 medium, 2 hard");
    expect(html).toContain("not solved in time");
  });
});

describe("placement helpers", () => {
  it("formats the clock and never goes below zero", () => {
    expect(formatClock(900)).toBe("15:00");
    expect(formatClock(61)).toBe("1:01");
    expect(formatClock(0)).toBe("0:00");
    expect(secondsUntil({ secondsLeft: 10, receivedAt: 1000 }, 1000)).toBe(10);
    expect(secondsUntil({ secondsLeft: 10, receivedAt: 1000 }, 5400)).toBe(6);
    expect(secondsUntil({ secondsLeft: 10, receivedAt: 1000 }, 60_000)).toBe(0);
  });

  it("keeps the answers of the current test only, and survives broken storage", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    saveAnswers(storage, "p1", [1, null]);
    expect(latestAnswers(storage, "p1", [null, null])).toEqual([1, null]);
    expect(latestAnswers(storage, "p2", [null, null])).toEqual([null, null]);
    expect(latestAnswers(storage, "p1", [null, null, null])).toEqual([null, null, null]);
    data.set([...data.keys()][0] ?? "", "{broken");
    expect(latestAnswers(storage, "p1", [null, null])).toEqual([null, null]);
    const full = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(() => saveAnswers(full, "p1", [1])).not.toThrow();
    expect(latestAnswers(full, "p1", [2])).toEqual([2]);
  });

  it("hands in once when time is up, never beside a submit that is still running", () => {
    expect(shouldHandIn({ left: 1, busy: false, sent: false })).toBe(false);
    expect(shouldHandIn({ left: 0, busy: false, sent: false })).toBe(true);
    expect(shouldHandIn({ left: 0, busy: true, sent: false })).toBe(false);
    expect(shouldHandIn({ left: 0, busy: false, sent: true })).toBe(false);
  });

  it("explains a test that ran out, and shows no error beside a result", () => {
    const result = { level: "beginner" as const, weakAreas: [], correct: 0, total: 1 };
    expect(shownError(base, null)).toBeNull();
    expect(shownError({ ...base, expired: true }, null)).toBe("PLACEMENT_EXPIRED");
    expect(shownError({ ...base, expired: true }, "AI_UNAVAILABLE")).toBe("AI_UNAVAILABLE");
    expect(shownError({ ...base, result }, "PLACEMENT_DONE")).toBeNull();
  });
});
