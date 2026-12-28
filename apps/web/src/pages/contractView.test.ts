import { BLOCK_PRESETS } from "@repo/config";
import { describe, expect, it } from "vitest";
import type { ContractView, TermsView } from "../lib/api";
import {
  checkForm,
  contractError,
  editInput,
  formError,
  loadTerms,
  matchWindows,
  opLines,
  rebase,
} from "./contractView";

const range = (weekday: number, start: string, end: string) => ({ weekday, start, end });
const old = [
  { id: "mon", ...range(1, "20:00", "22:00") },
  { id: "wed", ...range(3, "20:00", "22:00") },
];
const terms: TermsView = {
  schedule: old,
  tasksPerHour: 1,
  deadline: "2027-03-31",
  budgetMin: 60,
  blockMode: "blacklist",
  blacklist: ["youtube.com", "reddit.com"],
  whitelist: ["wikipedia.org"],
};
const view: ContractView = {
  now: "2026-12-07T13:10:00.000Z",
  tz: "Asia/Ho_Chi_Minh",
  version: "v1",
  goal: null,
  inForce: { ...terms, schedule: [...old, { id: "gone", ...range(5, "20:00", "21:00") }] },
  edited: terms,
  pending: [],
  protectedBlocks: [{ ...range(1, "12:00", "13:00"), label: null }],
  restDays: [],
  sickDay: null,
  lockdown: null,
  nextZone: null,
  check: null,
  blockedStudyDomains: [],
};

describe("which window a range of the form is", () => {
  const ids = (ranges: ReturnType<typeof range>[], from = old) =>
    matchWindows(ranges, from).map((w) => w.id);

  it("CHG-08: longer, shorter or moved hours keep their id", () => {
    expect(ids([range(1, "20:00", "23:00"), range(3, "09:00", "10:00")])).toEqual(["mon", "wed"]);
  });

  it("a range on another day is a new window", () => {
    expect(ids([range(1, "20:00", "22:00"), range(2, "20:00", "22:00")])).toEqual(["mon", null]);
  });

  it("the range that did not change comes first, then the largest overlap", () => {
    const day = [
      { id: "a", ...range(1, "08:00", "10:00") },
      { id: "b", ...range(1, "10:00", "12:00") },
    ];
    // a is gone; what is left is b, not a changed a.
    expect(ids([range(1, "10:00", "12:00")], day)).toEqual(["b"]);
    expect(ids([range(1, "09:30", "11:30"), range(1, "14:00", "15:00")], day)).toEqual(["b", "a"]);
  });
});

describe("the edit form", () => {
  it("TERM-02: untouched, it stands for the terms it was loaded from", () => {
    const input = editInput(loadTerms(terms), view);
    expect(input).toEqual({ version: "v1", terms });
  });

  it("TERM-02: the sites of every preset stay as they are, also those with www", () => {
    const edited = { ...terms, blacklist: Object.values(BLOCK_PRESETS).flat() };
    const input = editInput(loadTerms(edited), { ...view, edited });
    expect(input.terms.blacklist).toEqual(edited.blacklist);
    const typed = { ...loadTerms(terms), blacklist: "www.x.com\nX.com" };
    expect(editInput(typed, view).terms.blacklist).toEqual(["x.com"]);
  });

  it("follows the server field by field and keeps edits elsewhere", () => {
    const form = { ...loadTerms(terms), blacklist: "x.com", budgetMin: "10" };
    const next = { ...terms, budgetMin: 45, deadline: "2027-05-01" };
    expect(rebase(form, terms, next)).toEqual({
      ...loadTerms(next),
      blacklist: "x.com",
    });
  });

  it("TERM-06: the allowlist is sent in either mode", () => {
    const form = { ...loadTerms(terms), blockMode: "whitelist" as const };
    expect(editInput(form, view).terms.whitelist).toEqual(["wikipedia.org"]);
  });

  it("says the first broken rule: hours, then sites", () => {
    const form = loadTerms(terms);
    expect(checkForm(form, view)).toEqual({ hours: 4, tasks: 4, problem: null });
    const over = {
      ...form,
      windows: [{ days: [1 as const], start: "12:30", end: "14:00", label: "" }],
    };
    expect(checkForm(over, view).problem?.code).toBe("OVERLAPS_PROTECTED");
    expect(checkForm({ ...form, blacklist: "not a site" }, view).problem?.code).toBe(
      "INVALID_DOMAIN",
    );
  });

  it("TERM-04: a site that is in the contract already is not checked again", () => {
    const odd = { ...view, edited: { ...terms, blacklist: ["old_name.example"] } };
    expect(checkForm(loadTerms(odd.edited), odd).problem).toBeNull();
    expect(checkForm(loadTerms(odd.edited), view).problem?.code).toBe("INVALID_DOMAIN");
  });
});

describe("a change as text", () => {
  it("TERM-01: sites of one kind in one line, a removed window with its hours", () => {
    const lines = opLines(
      [
        { op: "removeWindow", windowId: "gone" },
        { op: "removeWindow", windowId: "unknown" },
        { op: "addDomain", list: "blacklist", domain: "a.com" },
        { op: "addDomain", list: "whitelist", domain: "b.com" },
        { op: "addDomain", list: "blacklist", domain: "c.com" },
      ],
      view,
    );
    expect(lines).toEqual([
      { type: "removeWindow", window: expect.objectContaining(range(5, "20:00", "21:00")) },
      { type: "removeWindow", window: null },
      { type: "addDomain", list: "blacklist", domains: ["a.com", "c.com"] },
      { type: "addDomain", list: "whitelist", domains: ["b.com"] },
    ]);
  });

  it("an unknown refusal still says something", () => {
    expect(contractError("X").key).toBe("contract.error.UNKNOWN");
    // The form is valid when it is sent, so the server means hours that it does not show.
    expect(contractError("DAILY_CAP").key).toBe("contract.error.DAILY_CAP");
    expect(formError("DAILY_CAP")).toBe("onboarding.schedule.error.DAILY_CAP");
    expect(contractError("INVALID_TIME").key).toBe("onboarding.schedule.error.INVALID_TIME");
    expect(contractError("APP_DOMAIN").key).toBe("onboarding.blocking.error.APP_DOMAIN");
  });
});
