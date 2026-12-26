import { APPEALABLE_VERIFIERS, GRADING } from "@repo/config";
import { err, ok, type Result } from "./result";
import { addMinutes, isBefore } from "./time";
import type { Instant } from "./types";

/** What a verifier found; "skipped" when the AI behind it was not available (VER-08). */
export type VerifierResult = "pass" | "fail" | "skipped";
export type VerifierResults = Partial<Record<string, VerifierResult>>;

/** VER-01: accepted between the first start of the task and handing in, both included. */
export const acceptedSince = (
  accepted: { slug: string; at: Instant }[],
  slug: string,
  since: Instant,
  now: Instant,
): boolean =>
  accepted.some((a) => a.slug === slug && !isBefore(a.at, since) && !isBefore(now, a.at));

/** VER-02: the added lines of every commit that counts, together. */
export function checkCommits(
  addedLines: number[],
  minChangedLines: number,
): Result<number, "COMMIT_NOT_FOUND"> {
  const total = addedLines.reduce((sum, n) => sum + n, 0);
  return total > 0 && total >= minChangedLines ? ok(total) : err("COMMIT_NOT_FOUND");
}

/** Words as VER-03 counts them: a letter or a digit makes a word, a lone dash does not. */
export const countWords = (text: string): number =>
  text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** VER-03. The editor reports what was pasted, so this only stops the lazy way. */
export function checkText(
  work: { text: string; pastedChars: number },
  rule: { minWords?: number; maxPasteChars: number },
): Result<true, "TEXT_TOO_SHORT" | "TEXT_PASTED"> {
  if (countWords(work.text) < (rule.minWords ?? 1)) return err("TEXT_TOO_SHORT");
  if (work.pastedChars > rule.maxPasteChars) return err("TEXT_PASTED");
  return ok(true);
}

/** VER-04: a new code for a session. `random` gives numbers in [0, 1). */
export function sessionCode(random: () => number): string {
  const chars = GRADING.SESSION_CODE_CHARS;
  return Array.from({ length: GRADING.SESSION_CODE_LENGTH }, () =>
    chars.charAt(Math.floor(random() * chars.length)),
  ).join("");
}

/** VER-04: whether what the grader read in the photo contains the code. */
export function codeMatches(seen: string | null, code: string): boolean {
  const read = (seen ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code !== "" && read.includes(code);
}

/** VER-05: 0 to 100. A criterion without a score counts as 0. */
export const rubricTotal = (
  criteria: { name: string; weight: number }[],
  scores: Partial<Record<string, number>>,
): number => criteria.reduce((sum, c) => sum + (c.weight * (scores[c.name] ?? 0)) / 100, 0);

/** VER-04, VER-05: enough points, and the code of the session where one is needed. */
export const aiVerdict = (score: number, passScore: number, coded: boolean): "pass" | "fail" =>
  coded && score >= passScore ? "pass" : "fail";

/** VER-08. */
export const gaveUp = (submittedAt: Instant, now: Instant): boolean =>
  !isBefore(now, addMinutes(submittedAt, GRADING.GIVE_UP_MIN));

/**
 * ATT-04, VER-08, VER-09: null until every verifier has a result. Of several failing ones an
 * automatic verifier is recorded first: an appeal could not save that submission.
 */
export function decideSubmission(
  verifiers: string[],
  results: VerifierResults,
): { verdict: "pass" | "fail"; verifier: string | null } | null {
  if (verifiers.length === 0) throw new Error("A submission needs at least one verifier");
  if (verifiers.some((v) => results[v] === undefined)) return null;
  const failed = verifiers.filter((v) => results[v] === "fail");
  const deciding = failed.find((v) => !APPEALABLE_VERIFIERS.includes(v)) ?? failed[0];
  return deciding === undefined
    ? { verdict: "pass", verifier: null }
    : { verdict: "fail", verifier: deciding };
}

/** APL-08: the regrade replaces one result; the others stay as they are. */
export const appealWon = (
  verifiers: string[],
  results: VerifierResults,
  regraded: string,
  verdict: "pass" | "fail",
): boolean => decideSubmission(verifiers, { ...results, [regraded]: verdict })?.verdict === "pass";
