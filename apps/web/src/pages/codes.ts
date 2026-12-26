import { GRADING } from "@repo/config";
import type { UiKey } from "@repo/voice";

const BLOCKED = [
  "DEBT_FIRST",
  "OLDEST_DEBT_FIRST",
  "ANOTHER_TASK_ACTIVE",
  "APPEAL_PENDING",
  "ATTEMPT_LIMIT",
] as const;
const ERRORS = [
  "TOO_SOON",
  "NOT_ACCEPTED_YET",
  "LEETCODE_DOWN",
  "COMMIT_NOT_FOUND",
  "GITHUB_DOWN",
  "TEXT_TOO_SHORT",
  "TEXT_PASTED",
  "IMAGE_REQUIRED",
  "UPLOAD_LIMIT",
  "UPLOAD_FAILED",
  "NOT_IN_SESSION",
  "QUIZ_NOT_READY",
  "QUESTION_CLOSED",
  "APPEAL_LIMIT",
  "APPEAL_WINDOW_CLOSED",
  "NOT_APPEALABLE",
  "NOT_STARTABLE",
  "NO_CONTRACT",
  "TRY_AGAIN",
] as const;

type Text = { key: UiKey; params: Record<string, number> };

/** Why a task cannot start (BOARD-03). */
export function blockedText(code: string): Text {
  return {
    key: `task.blocked.${BLOCKED.find((c) => c === code) ?? "UNKNOWN"}`,
    params: { max: GRADING.ATTEMPTS_PER_DAY },
  };
}

/** What a refused action means. Starting can also be refused for a reason of the board. */
export function errorText(code: string): Text {
  if (BLOCKED.some((c) => c === code)) return blockedText(code);
  return {
    key: `task.error.${ERRORS.find((c) => c === code) ?? "UNKNOWN"}`,
    params: { seconds: GRADING.EVIDENCE_WAIT_S, max: GRADING.UPLOADS_MAX },
  };
}
