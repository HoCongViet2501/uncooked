import { checkSchedule, type ProtectedBlock, type ScheduleWindow } from "@repo/core";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import type { ScheduleView } from "../lib/api";
import { SchedulePage } from "./SchedulePage";
import {
  isChanged,
  loadForm,
  previewSchedule,
  type Row,
  syncForm,
  toRanges,
  toRows,
} from "./scheduleView";
import { pageOpen, stepPath } from "./sourcesView";

const row = (days: number[], start: string, end: string, label = ""): Row => ({
  days: days as Row["days"],
  start,
  end,
  label,
});
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

describe("schedule rows", () => {
  it("turn into one range per day, and midnight as an end is 24:00", () => {
    expect(toRanges([row([3, 1], "22:00", "00:00")])).toEqual([
      { weekday: 1, start: "22:00", end: "24:00", label: null },
      { weekday: 3, start: "22:00", end: "24:00", label: null },
    ]);
    expect(toRanges([row([2], "23:00", "06:00", " Ngủ ")])).toEqual([
      { weekday: 2, start: "23:00", end: "06:00", label: "Ngủ" },
    ]);
  });

  it("group saved ranges by time and join sleep that was split at midnight", () => {
    const saved = EVERY_DAY.flatMap((weekday) => [
      { weekday, start: "00:00", end: "06:00", label: "Ngủ" },
      { weekday, start: "23:00", end: "24:00", label: "Ngủ" },
    ]);
    expect(toRows([...saved, { weekday: 2, start: "12:00", end: "13:00", label: null }])).toEqual([
      row([2], "12:00", "13:00"),
      row(EVERY_DAY, "23:00", "06:00", "Ngủ"),
    ]);
  });

  it("keep both halves when only one day has them, or when joining would change them", () => {
    expect(
      toRows([
        { weekday: 1, start: "23:00", end: "24:00", label: null },
        { weekday: 1, start: "00:00", end: "06:00", label: null },
      ]),
    ).toEqual([row([1], "00:00", "06:00"), row([1], "23:00", "00:00")]);
    expect(
      toRows([
        { weekday: 1, start: "05:00", end: "24:00", label: null },
        { weekday: 2, start: "00:00", end: "06:00", label: null },
      ]),
    ).toEqual([row([2], "00:00", "06:00"), row([1], "05:00", "00:00")]);
  });

  it("survive a round trip", () => {
    const rows = [row([1, 2, 3], "20:00", "22:00"), row([6], "22:00", "00:00")];
    expect(toRows(toRanges(rows))).toEqual(rows);
  });
});

describe("schedule preview (rules from core)", () => {
  it("ONB-11: counts hours and tasks per week", () => {
    expect(previewSchedule([row([1, 2], "20:00", "21:30")], [], 1.5)).toEqual({
      hours: 3,
      tasks: 4,
      problem: null,
    });
  });

  it("ONB-11: names the first weekday that breaks a rule", () => {
    const problem = (windows: Row[], blocks: Row[] = []) =>
      previewSchedule(windows, blocks, 1).problem;
    expect(problem([])).toEqual({ code: "SCHEDULE_EMPTY", weekday: null });
    expect(problem([row([], "20:00", "21:00")])).toEqual({ code: "SCHEDULE_EMPTY", weekday: null });
    expect(problem([row([1, 2], "20:00", "22:00"), row([2], "21:00", "23:00")])).toEqual({
      code: "WINDOWS_OVERLAP",
      weekday: 2,
    });
    // Sunday's sleep reaches into Monday morning.
    expect(problem([row([1], "05:00", "06:00")], [row([7], "23:00", "07:00")])).toEqual({
      code: "OVERLAPS_PROTECTED",
      weekday: 1,
    });
    // A row without a day would not be stored, so it is not passed over silently.
    const evening = row([1], "20:00", "22:00");
    const empty = { code: "ROW_WITHOUT_DAY", weekday: null };
    expect(problem([evening, row([], "08:00", "09:00")])).toEqual(empty);
    expect(problem([evening], [row([], "12:00", "13:00")])).toEqual(empty);
    expect(problem([row([4], "", "06:00")])).toEqual({ code: "INVALID_TIME", weekday: 4 });
  });
});

const base: ScheduleView = {
  step: "schedule",
  timezone: "Asia/Ho_Chi_Minh",
  tasksPerHour: 1,
  deadline: "2027-01-31",
  windows: [],
  protectedBlocks: [],
  estimate: null,
  assessment: null,
};

describe("schedule form state", () => {
  /** What the API stores and answers: split at midnight and sorted by day and time. */
  const store = (windows: Row[], blocks: Row[]): ScheduleView => {
    const checked = checkSchedule({
      windows: toRanges(windows).map((r, i) => ({ ...r, id: String(i) })) as ScheduleWindow[],
      protectedBlocks: toRanges(blocks) as (ProtectedBlock & { label: string | null })[],
    });
    if (!checked.ok) throw new Error(checked.code);
    const byTime = <T extends { weekday: number; start: string }>(ranges: T[]) =>
      [...ranges].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
    return {
      ...base,
      windows: byTime(toRanges(windows)).map(({ label: _label, ...r }) => r),
      protectedBlocks: byTime(checked.value.protectedBlocks),
    };
  };
  const fresh = loadForm(base, "Ngủ");
  const evening = row([1, 2], "20:00", "22:00");
  const [sleep] = fresh.blocks as [Row];

  it("a new user starts with a window without days and sleep, which count as changes", () => {
    expect(fresh.windows).toEqual([row([], "20:00", "22:00")]);
    expect(fresh.blocks).toEqual([row(EVERY_DAY, "23:00", "06:00", "Ngủ")]);
    expect(isChanged(fresh)).toBe(true);
    expect(isChanged(loadForm(store([evening], [sleep]), "Ngủ"))).toBe(false);
  });

  it("settles after a save, in whatever order the rows were entered", () => {
    const lunch = row([1], "12:00", "13:00", " Trưa ");
    for (const [windows, blocks] of [
      [[evening], [sleep, lunch]],
      [[evening, row([1], "06:00", "07:00")], [sleep]],
      [[row([3], "20:00", "22:00"), row([1], "20:00", "22:00")], []],
      [[evening], [row(EVERY_DAY, "00:00", "06:00"), row(EVERY_DAY, "23:00", "00:00")]],
      [[evening], [lunch, lunch]],
    ] as [Row[], Row[]][]) {
      const edited = { ...fresh, windows, blocks };
      expect(isChanged(edited)).toBe(true);
      const saved = syncForm(edited, store(windows, blocks));
      expect(isChanged(saved)).toBe(false);
      expect(saved.windows).toEqual(windows); // the rows do not jump around
      expect(isChanged({ ...saved, windows: [row([7], "20:00", "22:00")] })).toBe(true);
    }
  });

  it("takes over a save from another tab, unless there are edits here", () => {
    const loaded = loadForm(store([evening], [sleep]), "Ngủ");
    const other = store([row([5], "19:00", "21:00")], []);
    expect(syncForm(loaded, other).windows).toEqual([row([5], "19:00", "21:00")]);
    expect(syncForm(fresh, other).windows).toEqual([row([5], "19:00", "21:00")]);
    expect(isChanged(syncForm(loaded, other))).toBe(false);
    const edited = { ...loaded, windows: [row([6], "08:00", "10:00")] };
    const kept = syncForm(edited, other);
    expect(kept.windows).toEqual(edited.windows);
    expect(isChanged(kept)).toBe(true);
    // The same answer again changes nothing.
    expect(syncForm(kept, other)).toBe(kept);
  });
});

const render = (view: Partial<ScheduleView>, locale: "vi" | "en" = "vi") =>
  renderToString(
    <I18nProvider initialLocale={locale}>
      <SchedulePage
        view={{ ...base, ...view }}
        onSave={async () => {}}
        onEstimate={async () => {}}
        onExtend={async () => {}}
      />
    </I18nProvider>,
  ).replaceAll("<!-- -->", "");
const saved = {
  windows: [{ weekday: 1, start: "20:00", end: "22:00" }],
  estimate: { minHours: 60, maxHours: 100, why: "12 chương, mỗi chương 5 giờ." },
};

describe("schedule page", () => {
  it("starts with an empty window row and sleep, and says what cannot be blocked", () => {
    const html = render({});
    expect(html).toContain("Asia/Ho_Chi_Minh");
    expect(html).toContain('value="23:00"');
    expect(html).toContain("Điện thoại");
    expect(html).not.toContain("Ước tính");
  });

  it("ONB-12: a rejected plan shows both numbers and the deadline that would work", () => {
    const html = render({
      ...saved,
      assessment: {
        verdict: "reject",
        reason: "INSUFFICIENT_HOURS",
        committedHours: 36.27,
        shortHours: 23.73,
        feasibleDeadline: "2027-02-22",
      },
    });
    expect(html).toContain("60–100");
    expect(html).toContain("12 chương, mỗi chương 5 giờ.");
    expect(html).toContain("36,3");
    expect(html).toContain("23,8"); // rounded up: 23.7 more hours would still be short
    expect(html).toContain("22/02/2027");
    expect(html).not.toContain("Bước tiếp theo");
  });

  it("ONB-12: says so when no allowed deadline is late enough", () => {
    const html = render({
      ...saved,
      assessment: {
        verdict: "reject",
        reason: "INSUFFICIENT_HOURS",
        committedHours: 3,
        shortHours: 57,
        feasibleDeadline: null,
      },
    });
    expect(html).toContain("Không có hạn nào đủ");
  });

  it("ONB-12: an accepted plan leads on, with a warning below the middle of the range", () => {
    const assessment = {
      verdict: "ok_with_warning" as const,
      reason: null,
      committedHours: 70,
      shortHours: 0,
      feasibleDeadline: null,
    };
    const tight = render({ ...saved, step: "blocking", assessment }, "en");
    expect(tight).toContain("Tight");
    expect(tight).toContain("Next step");
    const fine = render({
      ...saved,
      step: "blocking",
      assessment: { ...assessment, verdict: "ok" },
    });
    expect(fine).toContain("Đủ giờ");
  });

  it("offers the estimate again when the schedule is saved but the AI was down", () => {
    expect(render({ windows: saved.windows })).toContain("Ước tính số giờ");
  });
});

describe("resuming onboarding", () => {
  it("ONB-04: every step leads to its page, and finished pages stay open", () => {
    expect(stepPath("schedule")).toBe("/onboarding/schedule");
    expect(stepPath("blocking")).toBe("/onboarding/blocking");
    expect(pageOpen("schedule", "/onboarding/placement")).toBe(true);
    expect(pageOpen("blocking", "/onboarding/schedule")).toBe(true);
    expect(pageOpen("placement", "/onboarding/placement")).toBe(true);
    expect(pageOpen("placement", "/onboarding/schedule")).toBe(false);
    expect(pageOpen("goal", "/onboarding/placement")).toBe(false);
  });
});
