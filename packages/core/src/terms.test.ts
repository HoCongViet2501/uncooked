import { TERMS } from "@repo/config";
import { describe, expect, it } from "vitest";
import { cancelChange, effectiveTerms, pendingChanges } from "./contract";
import { editTerms, projectedTerms, type TermsEdit } from "./terms";
import { BASE_TERMS } from "./testing";
import { addHours } from "./time";
import type { ContractChange } from "./types";

const NOW = "2026-12-07T08:00:00.000Z"; // Monday 15:00 in Vietnam
const ctx = { appHosts: ["app.example.com"] };
const { schedule, tasksPerHour, deadline, budgetMin, blockMode, blacklist, whitelist } = BASE_TERMS;
const same: TermsEdit = {
  schedule,
  tasksPerHour,
  deadline,
  budgetMin,
  blockMode,
  blacklist,
  whitelist,
};
for (const tz of ["Asia/Ho_Chi_Minh", "America/New_York"]) {
  const input = (over: Partial<Parameters<typeof editTerms>[0]> = {}) => ({
    base: BASE_TERMS,
    changes: [] as ContractChange[],
    protectedBlocks: [],
    tz,
    ...over,
  });
  const edit = (over: Partial<TermsEdit>, on = input()) =>
    editTerms(on, { ...same, ...over }, ctx, NOW);
  const code = (over: Partial<TermsEdit>, on = input()) => {
    const out = edit(over, on);
    return out.ok ? null : out.code;
  };
  const stored = (over: Partial<TermsEdit>, on = input()) => {
    const out = edit(over, on);
    if (!out.ok) throw new Error(out.code);
    return out.value.state;
  };

  describe(`editing a contract in ${tz}`, () => {
    it("TERM-01: the form starts from the terms with every pending change in force", () => {
      const changes = stored({ budgetMin: 90 });
      expect(projectedTerms(input({ changes })).budgetMin).toBe(90);
      expect(code({ budgetMin: 90 }, input({ changes }))).toBe("NO_CHANGE");
      expect(projectedTerms(input())).toEqual(BASE_TERMS);
    });

    it("TERM-04: tasks per hour within the limits and by whole steps", () => {
      const { TASKS_PER_HOUR_MIN: min, TASKS_PER_HOUR_MAX: max } = TERMS;
      for (const ok of [min, 1.5, max]) expect(code({ tasksPerHour: ok })).toBeNull();
      for (const bad of [0, min - 0.1, 1.2, max + TERMS.TASKS_PER_HOUR_STEP, Number.NaN])
        expect(code({ tasksPerHour: bad })).toBe("INVALID_TASKS_PER_HOUR");
    });

    it("TERM-04: leisure minutes are whole and not above the limit", () => {
      expect(code({ budgetMin: 0 })).toBeNull();
      expect(code({ budgetMin: TERMS.BUDGET_MAX_MIN })).toBeNull();
      for (const bad of [-1, 10.5, TERMS.BUDGET_MAX_MIN + 1])
        expect(code({ budgetMin: bad })).toBe("INVALID_BUDGET");
    });

    it("TERM-04: a new deadline follows ONB-01", () => {
      expect(code({ deadline: "2026-12-14" })).toBeNull();
      expect(code({ deadline: "2026-12-13" })).toBe("DEADLINE_TOO_SOON");
      expect(code({ deadline: "2029-12-31" })).toBe("DEADLINE_TOO_FAR");
      expect(code({ deadline: "2027-02-30" })).toBe("INVALID_DEADLINE");
    });

    it("TERM-04: the last window cannot go", () => {
      expect(code({ schedule: [] })).toBe("SCHEDULE_EMPTY");
    });

    it("TERM-04: only sites that are new are checked", () => {
      expect(code({ blacklist: [...blacklist, "com.vn"] })).toBe("INVALID_DOMAIN");
      expect(code({ blacklist: [...blacklist, "example.com"] })).toBe("APP_DOMAIN");
      const white = { ...BASE_TERMS, blockMode: "whitelist" as const, whitelist: ["a.org"] };
      const on = input({ base: white });
      const mode = { blockMode: white.blockMode, whitelist: white.whitelist };
      expect(code({ ...mode, whitelist: ["a.org", "com"] }, on)).toBe("INVALID_DOMAIN");
      // The app may stay open.
      expect(code({ ...mode, whitelist: ["a.org", "app.example.com"] }, on)).toBeNull();
      const old = input({ base: { ...BASE_TERMS, blacklist: ["com", "example.com"] } });
      expect(code({ blacklist: ["com", "example.com"], budgetMin: 30 }, old)).toBeNull();
    });

    it("TERM-04: fields that stay are not checked again", () => {
      const base = { ...BASE_TERMS, deadline: "2026-12-09", tasksPerHour: 9, budgetMin: 999 };
      const kept = { deadline: base.deadline, tasksPerHour: 9, budgetMin: 999 };
      expect(code({ ...kept, blacklist: [...blacklist, "x.com"] }, input({ base }))).toBeNull();
    });

    it("TERM-05: goal, playbook and the rest stay as they are", () => {
      const ops = stored({ budgetMin: 30 }).flatMap((c) => c.ops);
      expect(ops).toEqual([{ op: "set", field: "budgetMin", value: 30 }]);
    });

    it("TERM-06: leaving whitelist mode keeps the whitelist of that request", () => {
      const base = { ...BASE_TERMS, blockMode: "whitelist" as const, whitelist: ["a.org"] };
      const [change, ...more] = stored({ whitelist: [] }, input({ base }));
      expect(more).toEqual([]);
      expect(change).toMatchObject({
        kind: "relax",
        effectiveAt: addHours(NOW, 72),
        ops: [{ op: "set", field: "blockMode", value: "blacklist" }],
      });
      // Within one mode it can be edited.
      const kept = { blockMode: base.blockMode, whitelist: ["a.org", "b.org"] };
      expect(stored(kept, input({ base }))).toHaveLength(1);
    });

    it("TERM-06: while the old mode still holds, its sites cannot go in a second request", () => {
      const base = { ...BASE_TERMS, blockMode: "whitelist" as const, whitelist: ["a.org"] };
      const changes = stored({ whitelist: ["a.org"] }, input({ base }));
      const later = addHours(NOW, 1);
      const second = (list: string[], now = later) =>
        editTerms(input({ base, changes }), { ...same, whitelist: list }, ctx, now);
      expect(second([])).toEqual({ ok: false, code: "WHITELIST_IN_USE" });
      expect(second(["a.org", "b.org"]).ok).toBe(true);
      // Once the new mode holds, the list is free.
      expect(second([], addHours(NOW, 72)).ok).toBe(true);
    });

    it("CHG-12: allowed sites only: the switch waits for its sites, and can be cancelled", () => {
      const mode = { blockMode: "whitelist" as const, whitelist: ["a.org"] };
      const changes = stored(mode).map((c, i) => ({ ...c, id: String(i) }));
      expect(changes).toHaveLength(1);
      expect(changes[0]).toMatchObject({ kind: "relax", effectiveAt: addHours(NOW, 72) });
      expect(effectiveTerms(BASE_TERMS, changes, addHours(NOW, 71)).blockMode).toBe("blacklist");
      const after = effectiveTerms(BASE_TERMS, changes, addHours(NOW, 72));
      expect(after).toMatchObject(mode);
      expect(cancelChange(input({ changes }), "0", addHours(NOW, 1)).ok).toBe(true);
    });

    it("CHG-12: also when the sites were asked for earlier; at once when all are in force", () => {
      const sites = stored({ whitelist: ["a.org"] });
      const mode = { ...same, blockMode: "whitelist" as const, whitelist: ["a.org"] };
      const later = editTerms(input({ changes: sites }), mode, ctx, addHours(NOW, 1));
      expect(later.ok && later.value.state.at(-1)).toMatchObject({
        kind: "relax",
        effectiveAt: addHours(NOW, 73),
      });
      const done = editTerms(input({ changes: sites }), mode, ctx, addHours(NOW, 72));
      expect(done.ok && done.value.state.at(-1)).toMatchObject({
        kind: "tighten",
        effectiveAt: addHours(NOW, 72),
      });
    });

    it("CHG-12: back to allowed sites only while that mode still holds is at once", () => {
      const base = { ...BASE_TERMS, blockMode: "whitelist" as const, whitelist: ["a.org"] };
      const changes = stored({ whitelist: ["a.org"] }, input({ base }));
      const back = { ...same, blockMode: base.blockMode, whitelist: ["a.org", "b.org"] };
      const at = addHours(NOW, 1);
      const out = editTerms(input({ base, changes }), back, ctx, at);
      expect(out.ok && out.value.state.slice(1).map((c) => [c.kind, c.ops[0]?.op])).toEqual([
        ["tighten", "set"],
        ["relax", "addDomain"],
      ]);
    });

    it("TERM-01: a pending change without what a newer request replaced", () => {
      const first = stored({ budgetMin: 200, blacklist: blacklist.slice(1) });
      const at = addHours(NOW, 24);
      const again = editTerms(input({ changes: first }), { ...same, budgetMin: 120 }, ctx, at);
      if (!again.ok) throw new Error(again.code);
      const all = again.value.state;
      const budgets = pendingChanges(all, at)
        .flatMap((c) => c.ops)
        .filter((op) => op.op === "set");
      expect(budgets).toEqual([{ op: "set", field: "budgetMin", value: 120 }]);
      // Nothing is left of a change that was replaced as a whole.
      const back = editTerms(input({ changes: stored({ budgetMin: 200 }) }), same, ctx, at);
      expect(back.ok && pendingChanges(back.value.state, at)).toEqual([]);
      expect(pendingChanges(all, addHours(at, 72))).toEqual([]);
    });

    it("TERM-07: a limit of records in 24 hours", () => {
      const record = (requestedAt: string): ContractChange => ({
        id: requestedAt,
        group: "blocking",
        kind: "tighten",
        ops: [],
        requestedAt,
        effectiveAt: requestedAt,
        appliedAt: requestedAt,
        cancelledAt: null,
      });
      const many = (n: number, hours: number) =>
        Array.from({ length: n }, () => record(addHours(NOW, -hours)));
      const max = TERMS.CHANGES_PER_DAY;
      expect(code({ budgetMin: 30 }, input({ changes: many(max, 23) }))).toBe("CHANGE_LIMIT");
      expect(code({ budgetMin: 30 }, input({ changes: many(max - 1, 23) }))).toBeNull();
      expect(code({ budgetMin: 30 }, input({ changes: many(max, 24) }))).toBeNull();
    });

    it("CHG-06: the rules of the schedule still hold", () => {
      const long = { id: "x", weekday: 1 as const, start: "08:00" as const, end: "16:00" as const };
      expect(code({ schedule: [...schedule, long] })).toBe("DAILY_CAP");
    });
  });
}
