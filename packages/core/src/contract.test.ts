import { describe, expect, it } from "vitest";
import {
  applyDueChanges,
  cancelChange,
  changeProtectedBlocks,
  effectiveTerms,
  requestChange,
} from "./contract";
import { DAILY_SCHEDULE } from "./testing";
import { addHours, addMinutes } from "./time";
import type { ContractChange, ContractTerms, ProtectedBlock, ScheduleWindow } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const MON_15 = "2026-12-07T08:00:00.000Z"; // Monday 15:00 in Vietnam

const base: ContractTerms = {
  schedule: DAILY_SCHEDULE, // every day 20:00–21:00, ids d1..d7 (d1 = Monday)
  tasksPerHour: 2,
  deadline: "2027-03-31",
  goal: { text: "Solve 300 problems" },
  playbook: { slug: "dev-leetcode", version: 1 },
  blockMode: "blacklist",
  blacklist: ["youtube.com", "facebook.com"],
  whitelist: [],
  budgetMin: 60,
  extra: { level: "beginner" },
};

type Input = {
  base: ContractTerms;
  changes: ContractChange[];
  protectedBlocks: ProtectedBlock[];
  tz: string;
};
const input = (over: Partial<Input> = {}): Input => ({
  base,
  changes: [],
  protectedBlocks: [],
  tz: VN,
  ...over,
});

function request(desired: ContractTerms, now: string, over: Partial<Input> = {}) {
  const r = requestChange(input(over), desired, now);
  if (!r.ok) throw new Error(`requestChange failed: ${r.code}`);
  return r.value;
}

const monday = (start: string, end: string, id = "new"): ScheduleWindow =>
  ({ id, weekday: 1, start, end }) as ScheduleWindow;
const withWindow = (w: ScheduleWindow): ContractTerms => ({
  ...base,
  schedule: [...base.schedule.filter((x) => x.id !== w.id), w],
});

describe("contract changes", () => {
  it("CHG-01: a blocking tighten applies immediately", () => {
    const out = request({ ...base, blacklist: [...base.blacklist, "tiktok.com"] }, MON_15);
    expect(out.state).toEqual([
      {
        group: "blocking",
        kind: "tighten",
        ops: [{ op: "addDomain", list: "blacklist", domain: "tiktok.com" }],
        requestedAt: MON_15,
        effectiveAt: MON_15,
        appliedAt: MON_15,
        cancelledAt: null,
      },
    ]);
    expect(out.events).toEqual([{ type: "CHANGE_APPLIED", group: "blocking", kind: "tighten" }]);
    expect(effectiveTerms(base, out.state, MON_15).blacklist).toContain("tiktok.com");
  });

  it("CHG-02: a blocking relax is scheduled 72 hours later", () => {
    const out = request({ ...base, blacklist: ["youtube.com"] }, MON_15);
    expect(out.state).toMatchObject([
      {
        group: "blocking",
        kind: "relax",
        effectiveAt: "2026-12-10T08:00:00.000Z",
        appliedAt: null,
      },
    ]);
    expect(out.events).toEqual([
      {
        type: "CHANGE_SCHEDULED",
        group: "blocking",
        kind: "relax",
        effectiveAt: "2026-12-10T08:00:00.000Z",
      },
    ]);
    expect(effectiveTerms(base, out.state, "2026-12-10T07:59:00.000Z").blacklist).toHaveLength(2);
    expect(effectiveTerms(base, out.state, "2026-12-10T08:00:00.000Z").blacklist).toEqual([
      "youtube.com",
    ]);
  });

  it("CHG-03: a mixed patch splits by (group, kind) with separate effective times", () => {
    const desired: ContractTerms = {
      ...base,
      tasksPerHour: 3,
      schedule: base.schedule.filter((w) => w.id !== "d7"),
      budgetMin: 30,
      whitelist: ["leetcode.com"],
    };
    const out = request(desired, MON_15);
    expect(out.state.map((c) => [c.group, c.kind, c.effectiveAt])).toEqual([
      ["schedule", "tighten", "2026-12-07T17:00:00.000Z"],
      ["schedule", "relax", "2026-12-10T17:00:00.000Z"],
      ["blocking", "tighten", MON_15],
      ["blocking", "relax", "2026-12-10T08:00:00.000Z"],
    ]);
  });

  it("CHG-04: a pending relax can be cancelled; a tighten or an effective change cannot", () => {
    const relax = {
      ...request({ ...base, budgetMin: 90 }, MON_15).state[0],
      id: "c1",
    } as ContractChange;
    const cancelled = cancelChange(
      { base, changes: [relax], protectedBlocks: [] },
      "c1",
      addHours(MON_15, 1),
    );
    expect(cancelled.ok && cancelled.value.state[0]?.cancelledAt).toBe(addHours(MON_15, 1));
    expect(
      cancelled.ok && effectiveTerms(base, cancelled.value.state, addHours(MON_15, 80)).budgetMin,
    ).toBe(60);
    expect(
      cancelChange({ base, changes: [relax], protectedBlocks: [] }, "c1", addHours(MON_15, 72)),
    ).toEqual({
      ok: false,
      code: "ALREADY_EFFECTIVE",
    });
    const tighten = {
      ...request({ ...base, tasksPerHour: 3 }, MON_15).state[0],
      id: "c2",
    } as ContractChange;
    expect(cancelChange({ base, changes: [tighten], protectedBlocks: [] }, "c2", MON_15)).toEqual({
      ok: false,
      code: "NOT_CANCELLABLE",
    });
    expect(cancelChange({ base, changes: [tighten], protectedBlocks: [] }, "nope", MON_15)).toEqual(
      { ok: false, code: "NOT_FOUND" },
    );
  });

  it("CHG-05: applyDueChanges marks due changes applied once", () => {
    const changes = request({ ...base, budgetMin: 90 }, MON_15).state;
    const early = applyDueChanges(changes, addHours(MON_15, 71));
    expect(early.events).toEqual([]);
    const due = applyDueChanges(changes, addHours(MON_15, 73));
    expect(due.state[0]?.appliedAt).toBe(addHours(MON_15, 73));
    expect(due.events).toEqual([{ type: "CHANGE_APPLIED", group: "blocking", kind: "relax" }]);
    const again = applyDueChanges(due.state, addHours(MON_15, 74));
    expect(again).toEqual({ state: due.state, events: [] });
  });

  it("CHG-06: a change that takes a day over 8 hours is rejected", () => {
    const r = requestChange(input(), withWindow(monday("08:00", "15:30")), MON_15);
    expect(r).toEqual({ ok: false, code: "DAILY_CAP" });
  });

  it("CHG-06: the cap also holds between two pending changes", () => {
    const big = monday("10:00", "17:00", "big"); // Monday: 7h + 1h = 8h
    const start: ContractTerms = { ...base, schedule: [...base.schedule, big] };
    const desired: ContractTerms = {
      ...start,
      schedule: [...base.schedule, monday("08:00", "09:30")], // remove big (relax), add 1.5h (tighten)
    };
    const r = requestChange(input({ base: start }), desired, MON_15);
    expect(r).toEqual({ ok: false, code: "DAILY_CAP" });
  });

  it("CHG-07: adding a window takes effect from the next day", () => {
    const out = request(withWindow(monday("08:00", "09:00")), MON_15);
    expect(out.state).toMatchObject([
      { group: "schedule", kind: "tighten", effectiveAt: "2026-12-07T17:00:00.000Z" },
    ]);
    expect(effectiveTerms(base, out.state, MON_15).schedule).toHaveLength(7);
    expect(effectiveTerms(base, out.state, "2026-12-07T17:00:00.000Z").schedule).toHaveLength(8);
  });

  it("CHG-08: removing a window on Monday 15:00 takes effect at 00:00 Friday", () => {
    const desired = { ...base, schedule: base.schedule.filter((w) => w.id !== "d3") };
    expect(request(desired, MON_15).state).toMatchObject([
      { group: "schedule", kind: "relax", effectiveAt: "2026-12-10T17:00:00.000Z" },
    ]);
  });

  it("CHG-08: New York, 72 hours across the DST end lands on 00:00 EST Monday", () => {
    const desired = { ...base, schedule: base.schedule.filter((w) => w.id !== "d3") };
    // Thursday 2026-10-29 15:00 EDT; +72h = Sunday 2026-11-01 14:00 EST.
    expect(request(desired, "2026-10-29T19:00:00.000Z", { tz: NY }).state).toMatchObject([
      { kind: "relax", effectiveAt: "2026-11-02T05:00:00.000Z" },
    ]);
  });

  it("CHG-09: protected hours may not overlap current or pending windows; other edits apply now", () => {
    const blocks = (b: ProtectedBlock[]) => changeProtectedBlocks(input(), b, MON_15);
    expect(blocks([{ weekday: 1, start: "20:30", end: "21:30" }])).toEqual({
      ok: false,
      code: "OVERLAPS_WINDOW",
    });
    const pending = request(
      {
        ...base,
        schedule: [...base.schedule, { id: "t", weekday: 2, start: "10:00", end: "11:00" }],
      },
      MON_15,
    ).state;
    expect(
      changeProtectedBlocks(
        input({ changes: pending }),
        [{ weekday: 2, start: "10:30", end: "12:00" }],
        MON_15,
      ),
    ).toEqual({ ok: false, code: "OVERLAPS_WINDOW" });
    const ok = blocks([{ weekday: 1, start: "22:00", end: "23:00" }]);
    expect(ok).toEqual({
      ok: true,
      value: {
        state: [{ weekday: 1, start: "22:00", end: "23:00" }],
        events: [{ type: "CHANGE_APPLIED", group: "protected", kind: null }],
      },
    });
    const existing: ProtectedBlock[] = [{ weekday: 1, start: "06:00", end: "08:00" }];
    const removed = changeProtectedBlocks(input({ protectedBlocks: existing }), [], MON_15);
    expect(removed.ok && removed.value.state).toEqual([]);
  });

  it("CHG-10: a field outside the table is a schedule-group relax", () => {
    const out = request({ ...base, extra: { level: "advanced" } }, MON_15);
    expect(out.state).toMatchObject([
      {
        group: "schedule",
        kind: "relax",
        ops: [{ op: "setExtra", key: "level", value: "advanced" }],
      },
    ]);
  });

  it("CHG-11: the effective contract includes a due change before apply-changes runs", () => {
    const changes = request({ ...base, budgetMin: 90 }, MON_15).state;
    expect(changes[0]?.appliedAt).toBeNull();
    expect(effectiveTerms(base, changes, "2026-12-10T08:05:00.000Z").budgetMin).toBe(90);
  });
});

describe("contract changes: no way around the 72-hour wait", () => {
  it("moving a window while extending it by a minute is a relax", () => {
    const out = request(withWindow(monday("08:00", "09:01", "d1")), MON_15);
    expect(out.state.map((c) => c.kind)).toEqual(["relax"]);
  });

  it("purely extending a window is a tighten", () => {
    const out = request(withWindow(monday("19:30", "21:00", "d1")), MON_15);
    expect(out.state.map((c) => c.kind)).toEqual(["tighten"]);
  });

  it("the newest request on a field replaces an older pending one", () => {
    const first = request({ ...base, budgetMin: 120 }, MON_15).state;
    const t1 = addHours(MON_15, 1);
    const changes = request({ ...base, budgetMin: 90 }, t1, { changes: first }).state;
    expect(effectiveTerms(base, changes, addHours(MON_15, 72)).budgetMin).toBe(60);
    expect(effectiveTerms(base, changes, addHours(t1, 72)).budgetMin).toBe(90);
  });

  it("requesting the current value again voids a pending relax at once", () => {
    const first = request({ ...base, budgetMin: 120 }, MON_15).state;
    const back = request(base, addHours(MON_15, 1), { changes: first });
    expect(back.state.slice(first.length).map((c) => [c.kind, c.effectiveAt])).toEqual([
      ["tighten", addHours(MON_15, 1)],
    ]);
    const changes = back.state;
    expect(effectiveTerms(base, changes, addHours(MON_15, 100)).budgetMin).toBe(60);
  });

  it("a tighten followed by a relax keeps the tighter value for 72 hours", () => {
    const first = request({ ...base, budgetMin: 30 }, MON_15).state;
    const t1 = addMinutes(MON_15, 10);
    const changes = request(base, t1, { changes: first }).state;
    expect(effectiveTerms(base, changes, addHours(t1, 1)).budgetMin).toBe(30);
    expect(effectiveTerms(base, changes, addHours(t1, 72)).budgetMin).toBe(60);
  });

  it("an unchanged contract is NO_CHANGE", () => {
    expect(requestChange(input(), base, MON_15)).toEqual({ ok: false, code: "NO_CHANGE" });
  });

  it("the final blocklist must stay valid", () => {
    expect(requestChange(input(), { ...base, blacklist: [] }, MON_15)).toEqual({
      ok: false,
      code: "BLACKLIST_REQUIRED",
    });
  });
});

describe("contract changes: classification table (§11)", () => {
  const kinds = (desired: ContractTerms, from: ContractTerms = base) =>
    request(desired, MON_15, { base: from }).state.map((c) => [c.group, c.kind]);

  it("CHG-03: each field is classified by the §11 table", () => {
    expect(kinds({ ...base, tasksPerHour: 1 })).toEqual([["schedule", "relax"]]);
    expect(kinds({ ...base, deadline: "2027-02-28" })).toEqual([["schedule", "tighten"]]);
    expect(kinds({ ...base, deadline: "2027-04-30" })).toEqual([["schedule", "relax"]]);
    expect(kinds({ ...base, goal: { text: "Solve 100 problems" } })).toEqual([
      ["schedule", "relax"],
    ]);
    expect(kinds({ ...base, playbook: { slug: "student-exam", version: 1 } })).toEqual([
      ["schedule", "relax"],
    ]);
    expect(kinds({ ...base, budgetMin: 90 })).toEqual([["blocking", "relax"]]);
    const white: ContractTerms = { ...base, whitelist: ["leetcode.com", "github.com"] };
    expect(kinds({ ...white, blockMode: "whitelist" }, white)).toEqual([["blocking", "tighten"]]);
    expect(kinds(white, { ...white, blockMode: "whitelist" })).toEqual([["blocking", "relax"]]);
    expect(kinds({ ...white, whitelist: ["leetcode.com"] }, white)).toEqual([
      ["blocking", "tighten"],
    ]);
    expect(kinds({ ...base, extra: {} })).toEqual([["schedule", "relax"]]);
  });

  it("CHG-10: removing an unknown field drops it from the effective contract", () => {
    const out = request({ ...base, extra: {} }, MON_15);
    expect(effectiveTerms(base, out.state, "2026-12-11T00:00:00.000Z").extra).toEqual({});
  });

  it("CHG-09: protected hours with a malformed time are rejected", () => {
    expect(
      changeProtectedBlocks(input(), [{ weekday: 1, start: "25:00", end: "26:00" }], MON_15),
    ).toEqual({
      ok: false,
      code: "INVALID_TIME",
    });
  });
});
