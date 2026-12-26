import { BLOCK_PRESETS } from "@repo/config";
import { describe, expect, it } from "vitest";
import { overlaps, validateBlocklist } from "./enforcement";
import {
  buildBlocklist,
  checkBlockingStep,
  checkExtension,
  type SignInput,
  signContract,
  studyDomains,
} from "./signing";
import { onboardingStep } from "./sources";
import type { ScheduleWindow, Weekday } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const APP = ["uncooked.app", "api.uncooked.app"];
const list = (over: Partial<Parameters<typeof buildBlocklist>[0]> = {}) =>
  buildBlocklist({ presets: [], custom: [], whitelist: [], blockMode: "blacklist", ...over }, APP);

describe("step order up to signing (ONB-04)", () => {
  const at = (scheduleAccepted: boolean, blockingDone: boolean) =>
    onboardingStep({
      goalConfirmed: true,
      missing: [],
      roadmapWeeks: 4,
      placementDone: true,
      scheduleAccepted,
      blockingDone,
    });

  it("ONB-04: signing comes after blocking, and a rejected schedule leads back to step 5", () => {
    expect(at(true, false)).toBe("blocking");
    expect(at(true, true)).toBe("sign");
    expect(at(false, true)).toBe("schedule");
  });
});

describe("blocklist (ONB-14, ENF-19)", () => {
  it("ONB-14: opens once the schedule is accepted", () => {
    for (const step of ["goal", "sources", "placement", "schedule"] as const)
      expect(checkBlockingStep(step)).toEqual({ ok: false, code: "SCHEDULE_REQUIRED" });
    for (const step of ["blocking", "sign"] as const) expect(checkBlockingStep(step).ok).toBe(true);
  });

  it("ONB-14: presets and own domains form one list without duplicates", () => {
    const result = list({ presets: ["video"], custom: ["youtube.com", "9gag.com"] });
    expect(result).toEqual({
      ok: true,
      value: {
        blockMode: "blacklist",
        blacklist: [...BLOCK_PRESETS.video, "9gag.com"],
        whitelist: [],
      },
    });
  });

  it("ONB-14: refuses unknown presets, the app itself and bare suffixes", () => {
    expect(list({ presets: ["toString"] })).toEqual({ ok: false, code: "UNKNOWN_PRESET" });
    for (const domain of ["uncooked.app", "api.uncooked.app"])
      expect(list({ custom: [domain] })).toEqual({ ok: false, code: "APP_DOMAIN" });
    for (const domain of ["com", "com.vn", "co.uk", ""]) {
      expect(list({ custom: [domain] })).toEqual({ ok: false, code: "INVALID_DOMAIN" });
      expect(list({ presets: ["video"], blockMode: "whitelist", whitelist: [domain] })).toEqual({
        ok: false,
        code: "INVALID_DOMAIN",
      });
    }
    expect(list({ custom: ["24h.com.vn"] }).ok).toBe(true);
  });

  it("ONB-14: the whitelist counts only in whitelist mode", () => {
    const input = { custom: ["9gag.com"], whitelist: ["github.com"] };
    expect(list(input)).toMatchObject({ value: { whitelist: [] } });
    expect(list({ ...input, blockMode: "whitelist" })).toMatchObject({
      value: { whitelist: ["github.com"] },
    });
    expect(list({ custom: ["9gag.com"], blockMode: "whitelist" })).toEqual({
      ok: false,
      code: "WHITELIST_REQUIRED",
    });
    expect(list()).toEqual({ ok: false, code: "BLACKLIST_REQUIRED" });
  });

  it("ENF-19: a subdomain of a domain in the other list is a conflict, in both directions", () => {
    const check = (black: string, white: string) =>
      validateBlocklist({ blockMode: "whitelist", blacklist: [black], whitelist: [white] });
    for (const [black, white] of [
      ["youtube.com", "m.youtube.com"],
      ["m.youtube.com", "YouTube.com"],
    ] as const)
      expect(check(black, white)).toEqual({ ok: false, code: "DOMAIN_CONFLICT" });
    expect(check("youtube.com", "notyoutube.com").ok).toBe(true);
  });

  it("the shipped presets leave developer documentation open", () => {
    const { blacklist } = { blacklist: Object.values(BLOCK_PRESETS).flat() as string[] };
    const docs = ["docs.aws.amazon.com", "developers.facebook.com", "accounts.google.com"];
    expect(studyDomains(docs, blacklist).blocked).toEqual([]);
  });

  it("the shipped presets are valid and do not repeat a domain", () => {
    const all = Object.values(BLOCK_PRESETS).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(list({ presets: Object.keys(BLOCK_PRESETS) }).ok).toBe(true);
  });
});

describe("study domains (ONB-15)", () => {
  it("ONB-15: the blocklist wins over a material's domain, its parent and its subdomains", () => {
    expect(
      studyDomains(["m.youtube.com", "ocw.mit.edu", "x.com"], ["youtube.com", "video.x.com"]),
    ).toEqual({ open: ["ocw.mit.edu"], blocked: ["m.youtube.com", "x.com"] });
    expect(overlaps("a.com", "ba.com")).toBe(false);
  });
});

describe("extension check (ONB-16)", () => {
  it("ONB-16: needs one device that may run in incognito", () => {
    const now = "2026-12-07T13:00:00.000Z";
    const seen = (incognitoAllowed: boolean, lastSyncAt: string | null = now) => ({
      incognitoAllowed,
      lastSyncAt,
    });
    // A browser that had the extension once is no browser that has it.
    for (const old of [null, "2026-12-07T12:44:59.000Z"])
      expect(checkExtension([seen(true, old)], now)).toEqual({
        ok: false,
        code: "EXTENSION_REQUIRED",
      });
    expect(checkExtension([seen(true, "2026-12-07T12:45:00.000Z")], now).ok).toBe(true);
    expect(checkExtension([], now)).toEqual({ ok: false, code: "EXTENSION_REQUIRED" });
    expect(checkExtension([seen(false)], now)).toEqual({
      ok: false,
      code: "INCOGNITO_REQUIRED",
    });
    expect(checkExtension([seen(false), seen(true)], now).ok).toBe(true);
  });
});

describe("signing (ONB-17)", () => {
  const schedule = ([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map(
    (weekday) => ({ id: `w${weekday}`, weekday, start: "20:00", end: "22:00" }) as ScheduleWindow,
  );
  const input = (over: Partial<SignInput<string>> = {}): SignInput<string> => ({
    step: "sign",
    shownVersion: "v1",
    currentVersion: "v1",
    typed: "Tôi tự ký. Tôi tự chịu.",
    sentence: "Tôi tự ký. Tôi tự chịu.",
    roadmap: ["a", "b"],
    samePhase: (a, b) => a === b,
    userId: "u",
    terms: {
      schedule,
      tasksPerHour: 1,
      deadline: "2027-02-01",
      goal: {},
      playbook: { slug: "dev-leetcode", version: 1 },
      blockMode: "blacklist",
      blacklist: ["youtube.com"],
      whitelist: [],
      budgetMin: 60,
      extra: {},
    },
    ...over,
  });
  // Sunday 23:30 in Vietnam, 11:30 the same day in New York.
  const NOW = "2027-01-03T16:30:00.000Z";

  it("ONB-17: refuses an unfinished draft, changed terms and a wrong sentence, in this order", () => {
    const wrong = { shownVersion: "v0", typed: "ok" };
    const sign = (over: Partial<SignInput<string>>) =>
      signContract(input(over), { now: NOW, tz: VN });
    expect(sign({ ...wrong, step: "schedule" })).toEqual({ ok: false, code: "NOT_READY_TO_SIGN" });
    expect(sign(wrong)).toEqual({ ok: false, code: "SUMMARY_CHANGED" });
    expect(sign({ typed: "tôi tự ký. Tôi tự chịu." })).toEqual({
      ok: false,
      code: "SENTENCE_MISMATCH",
    });
  });

  it("ONB-17: spaces and decomposed diacritics do not matter, as for EMG-04", () => {
    const typed = `  ${"Tôi tự ký.  Tôi tự chịu.".normalize("NFD")} `;
    expect(signContract(input({ typed }), { now: NOW, tz: VN }).ok).toBe(true);
  });

  it("ONB-17: plans the user's own tomorrow and fits the roadmap to the weeks left", () => {
    for (const [tz, date, startsAt] of [
      [VN, "2027-01-04", "2027-01-04T13:00:00.000Z"],
      [NY, "2027-01-04", "2027-01-05T01:00:00.000Z"],
    ] as const) {
      const signed = signContract(input(), { now: NOW, tz });
      if (!signed.ok) throw new Error(signed.code);
      const { firstDay, roadmap } = signed.value;
      expect(firstDay).toMatchObject({ date, tz, quota: 2, planAfter: NOW, plannedAt: null });
      expect(firstDay.windows[0]?.startsAt).toBe(startsAt);
      expect(roadmap.join("")).toBe("aaabb"); // 29 days
    }
  });

  it("ONB-17: across the start of daylight saving the window keeps its wall-clock time", () => {
    const signed = signContract(input({ terms: { ...input().terms, deadline: "2027-05-01" } }), {
      now: "2027-03-13T17:00:00.000Z",
      tz: NY,
    });
    if (!signed.ok) throw new Error(signed.code);
    expect(signed.value.firstDay.date).toBe("2027-03-14");
    expect(signed.value.firstDay.windows[0]?.startsAt).toBe("2027-03-15T00:00:00.000Z");
  });
});
