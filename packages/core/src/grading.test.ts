import { describe, expect, it } from "vitest";
import {
  acceptedSince,
  aiVerdict,
  appealWon,
  checkCommits,
  checkText,
  codeMatches,
  decideSubmission,
  gaveUp,
  rubricTotal,
  sessionCode,
} from "./grading";

const T0 = "2026-12-07T13:00:00.000Z";
const at = (min: number) => new Date(Date.parse(T0) + min * 60_000).toISOString();

describe("evidence", () => {
  it("VER-01: the problem has to be accepted between the first start and handing in", () => {
    const accepted = (slug: string, min: number) => [{ slug, at: at(min) }];
    expect(acceptedSince(accepted("two-sum", 0), "two-sum", T0, at(30))).toBe(true);
    expect(acceptedSince(accepted("two-sum", 30), "two-sum", T0, at(30))).toBe(true);
    expect(acceptedSince(accepted("two-sum", -1), "two-sum", T0, at(30))).toBe(false);
    expect(acceptedSince(accepted("two-sum", 31), "two-sum", T0, at(30))).toBe(false);
    expect(acceptedSince(accepted("3sum", 10), "two-sum", T0, at(30))).toBe(false);
  });

  it("VER-02: changed lines of all commits count together", () => {
    expect(checkCommits([4, 6], 10)).toEqual({ ok: true, value: 10 });
    expect(checkCommits([9], 10)).toEqual({ ok: false, code: "COMMIT_NOT_FOUND" });
    expect(checkCommits([], 1)).toEqual({ ok: false, code: "COMMIT_NOT_FOUND" });
  });

  it("VER-03: short or pasted text is refused", () => {
    const rule = { minWords: 3, maxPasteChars: 40 };
    expect(checkText({ text: "một hai ba", pastedChars: 40 }, rule).ok).toBe(true);
    expect(checkText({ text: "một hai - …", pastedChars: 0 }, rule)).toEqual({
      ok: false,
      code: "TEXT_TOO_SHORT",
    });
    expect(checkText({ text: "một hai ba", pastedChars: 41 }, rule)).toEqual({
      ok: false,
      code: "TEXT_PASTED",
    });
    expect(checkText({ text: " ", pastedChars: 0 }, { maxPasteChars: 40 }).ok).toBe(false);
  });

  it("VER-04: the code in the photo has to be the code of the session", () => {
    expect(sessionCode(() => 0)).toBe("AAAA");
    expect(sessionCode(() => 0.999)).toBe("9999");
    expect(codeMatches("k7 pq", "K7PQ")).toBe(true);
    expect(codeMatches("Mã: K7PQ", "K7PQ")).toBe(true);
    expect(codeMatches("K7P", "K7PQ")).toBe(false);
    expect(codeMatches(null, "K7PQ")).toBe(false);
    expect(codeMatches("anything", "")).toBe(false);
  });
});

describe("scores and decision", () => {
  it("VER-05: code adds up the weighted scores", () => {
    const criteria = [
      { name: "a", weight: 70 },
      { name: "b", weight: 30 },
    ];
    expect(rubricTotal(criteria, { a: 100, b: 0 })).toBe(70);
    expect(rubricTotal(criteria, { a: 50, b: 50 })).toBe(50);
    expect(rubricTotal(criteria, { a: 100 })).toBe(70); // a missing score counts as 0
  });

  it("VER-08: an open verifier is given up after GIVE_UP_MIN", () => {
    expect(gaveUp(T0, at(9))).toBe(false);
    expect(gaveUp(T0, at(10))).toBe(true);
  });

  it("VER-08: skipped verifiers leave the decision to the others", () => {
    expect(decideSubmission(["ai_text", "quiz"], { ai_text: "skipped", quiz: "fail" })).toEqual({
      verdict: "fail",
      verifier: "quiz",
    });
    expect(decideSubmission(["ai_text", "quiz"], { ai_text: "skipped", quiz: "skipped" })).toEqual({
      verdict: "pass",
      verifier: null,
    });
  });

  it("VER-09: no verdict before every verifier has a result", () => {
    expect(decideSubmission(["ai_text", "quiz"], { ai_text: "fail" })).toBeNull();
    expect(decideSubmission(["ai_text", "quiz"], { ai_text: "pass", quiz: "pass" })).toEqual({
      verdict: "pass",
      verifier: null,
    });
  });

  it("VER-09: with both failing the automatic verifier is recorded", () => {
    expect(decideSubmission(["ai_text", "quiz"], { ai_text: "fail", quiz: "fail" })).toEqual({
      verdict: "fail",
      verifier: "quiz",
    });
  });

  it("ATT-04: an empty verifier list is a programming error", () => {
    expect(() => decideSubmission([], {})).toThrow();
  });

  it("APL-08: a win needs the regrade and every other verifier", () => {
    const verify = ["ai_text", "quiz"];
    expect(appealWon(verify, { ai_text: "fail", quiz: "pass" }, "ai_text", "pass")).toBe(true);
    expect(appealWon(verify, { ai_text: "fail", quiz: "pass" }, "ai_text", "fail")).toBe(false);
    expect(appealWon(verify, { ai_text: "fail", quiz: "fail" }, "ai_text", "pass")).toBe(false);
  });
});

it("VER-04, VER-05: an AI grade passes with enough points and the right code", () => {
  expect(aiVerdict(70, 70, true)).toBe("pass");
  expect(aiVerdict(69.9, 70, true)).toBe("fail");
  expect(aiVerdict(100, 70, false)).toBe("fail");
});
