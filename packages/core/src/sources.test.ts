import { describe, expect, it } from "vitest";
import {
  layoutRoadmap,
  missingSources,
  onboardingStep,
  ownershipProven,
  roadmapWeekCount,
  type SourceNeeds,
  type SourceState,
} from "./sources";

const none: SourceState = { connections: [], outlinedMaterials: 0 };
const leetcode: SourceNeeds = { connections: ["leetcode"], repo: false, materials: false };
const github: SourceNeeds = { connections: ["github"], repo: true, materials: false };
const exam: SourceNeeds = { connections: [], repo: false, materials: true };

describe("onboarding sources", () => {
  it("ONB-04: an unverified connection is still missing", () => {
    expect(missingSources(leetcode, none)).toEqual(["leetcode"]);
    const declared = [{ provider: "leetcode" as const, verified: false, repo: null }];
    expect(missingSources(leetcode, { ...none, connections: declared })).toEqual(["leetcode"]);
    const verified = [{ provider: "leetcode" as const, verified: true, repo: null }];
    expect(missingSources(leetcode, { ...none, connections: verified })).toEqual([]);
  });

  it("ONB-04: github_commit playbooks also need a repo", () => {
    const connected = { provider: "github" as const, verified: true, repo: null };
    expect(missingSources(github, none)).toEqual(["github", "repo"]);
    expect(missingSources(github, { ...none, connections: [connected] })).toEqual(["repo"]);
    expect(
      missingSources(github, { ...none, connections: [{ ...connected, repo: "a/log" }] }),
    ).toEqual([]);
  });

  it("ONB-04: user_materials playbooks need one outlined material", () => {
    expect(missingSources(exam, none)).toEqual(["materials"]);
    expect(missingSources(exam, { ...none, outlinedMaterials: 1 })).toEqual([]);
  });

  it("ONB-04: the step follows goal, sources, placement, schedule", () => {
    const at = (
      goalConfirmed: boolean,
      missing: ("leetcode" | "materials")[],
      roadmapWeeks: number,
      placementDone = false,
    ) =>
      onboardingStep({
        goalConfirmed,
        missing,
        roadmapWeeks,
        placementDone,
        scheduleAccepted: false,
        blockingDone: false,
      });
    expect(at(false, [], 5)).toBe("goal");
    expect(at(true, ["leetcode"], 5)).toBe("sources");
    expect(at(true, [], 0)).toBe("sources");
    expect(at(true, [], 5)).toBe("placement");
    expect(at(true, [], 5, true)).toBe("schedule");
    // A result does not skip a roadmap that has to be built again.
    expect(at(true, [], 0, true)).toBe("sources");
  });

  it("ONB-05: weeks are counted from the local date and rounded up", () => {
    // 02:00Z is 25/12 in Vietnam and still 24/12 in New York.
    const now = "2026-12-25T02:00:00.000Z";
    expect(roadmapWeekCount("2027-01-01", { now, tz: "Asia/Ho_Chi_Minh" })).toEqual({
      ok: true,
      value: 1,
    });
    expect(roadmapWeekCount("2027-01-01", { now, tz: "America/New_York" })).toEqual({
      ok: true,
      value: 2,
    });
    // Across the New York DST change (14/03/2027): 86 days.
    expect(roadmapWeekCount("2027-03-20", { now, tz: "America/New_York" })).toEqual({
      ok: true,
      value: 13,
    });
  });

  it("ONB-05: a deadline that has come or passed cannot be planned", () => {
    const now = "2026-12-25T02:00:00.000Z";
    const passed = { ok: false, code: "DEADLINE_PASSED" };
    expect(roadmapWeekCount("2026-12-25", { now, tz: "Asia/Ho_Chi_Minh" })).toEqual(passed);
    expect(roadmapWeekCount("2026-12-25", { now, tz: "America/New_York" }).ok).toBe(true);
  });

  it("ONB-05: phases are laid out to exactly the number of weeks", () => {
    const names = (phases: { n: string; weeks: number }[], total: number) => {
      const r = layoutRoadmap(phases, total);
      return r.ok ? r.value.map((p) => p.n).join("") : r.code;
    };
    const abc = (a: number, b: number, c: number) => [
      { n: "a", weeks: a },
      { n: "b", weeks: b },
      { n: "c", weeks: c },
    ];
    expect(names(abc(1, 2, 1), 4)).toBe("abbc");
    expect(names(abc(2, 4, 2), 4)).toBe("abbc");
    expect(names(abc(1, 1, 1), 5)).toHaveLength(5);
    // Every phase keeps at least one week, even next to a very long one.
    expect(names(abc(100, 1, 1), 4)).toBe("aabc");
    expect(names(abc(1, 1, 1), 2)).toBe("INVALID_PHASES");
    expect(names([], 2)).toBe("INVALID_PHASES");
    expect(names(abc(0, 0, 0), 4)).toBe("INVALID_PHASES");
    expect(names(abc(3, -1, 1), 4)).toBe("INVALID_PHASES");
  });

  it("ONB-05: any phase lengths give the exact total with every phase present, in order", () => {
    for (let total = 1; total <= 12; total++) {
      for (let a = 1; a <= 9; a += 2) {
        for (let b = 1; b <= 9; b++) {
          const r = layoutRoadmap(
            [
              { n: 0, weeks: a },
              { n: 1, weeks: b },
            ],
            total,
          );
          if (total < 2) expect(r.ok).toBe(false);
          else {
            const order = r.ok ? r.value.map((p) => p.n) : [];
            expect(order).toHaveLength(total);
            expect(new Set(order).size).toBe(2);
            expect([...order].sort()).toEqual(order);
          }
        }
      }
    }
  });

  it("ONB-06: ownership needs the issued code in About Me, in any case", () => {
    expect(ownershipProven("hi UNCOOKED-ab12cd34 there", "uncooked-AB12CD34")).toBe(true);
    expect(ownershipProven("uncooked-ab12", "uncooked-ab12cd34")).toBe(false);
    expect(ownershipProven(null, "uncooked-ab12cd34")).toBe(false);
    expect(ownershipProven("anything", "")).toBe(false);
  });
});
