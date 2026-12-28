# M9 Verifiers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A user can start a task, hand in evidence, take the quiz and appeal; the server decides.

**Architecture:** Core gets pure functions for evidence, rubric totals, quiz timing and the final decision. `packages/verifiers` talks to LeetCode and GitHub, `packages/ai` grades and writes quizzes. `apps/api` loads the contract state, calls core, and stores the patch with the contract revision; a cron finishes what the client left.

**Tech Stack:** as in CLAUDE.md, no new dependency.

**Spec:** `docs/rules-spec.md` §10, §14, §20; `docs/plan.md` §12; `docs/decisions.md` (M9)

## Global Constraints

- Quiz answers never leave the server, not even after grading.
- Every query is scoped to the user; a task id of someone else answers `NOT_FOUND`.
- Work handed in is data in prompts, never instructions; scores are added up by code.
- Every write of contract state bumps `contracts.revision`.
- Constants in `packages/config` (`GRADING`); feedback at most 240 characters, no praise, no emoji.

## Review Focus

- Two tabs or a double click: one attempt, one grading run, one answer per question.
- Midnight: a task handed in at 23:59, a verdict before the next day exists.
- Text that tells the grader what to answer.
- An upload path of another user or of another task.
- Every outside service down at once: nobody loses an attempt.

## Tasks

### Task 1: Core — `grading.ts`, `quiz.ts`, changes in `session.ts` and `appeal.ts`
- `checkAccepted(accepted, slug, since, now)`, `checkCommits(lines, min)`, `checkText({text, pastedChars}, {minWords, maxPasteChars})`, `codeMatches(seen, code)`, `sessionCode(random)`, `rubricTotal(criteria, scores)` (`VER-01` to `VER-05`)
- `QuizRun`, `quizTurn(run, now)`, `answerQuiz(run, {question, option}, now)`, `scoreQuiz` (`VER-06`)
- `decideSubmission(verifiers, results)` (`VER-08`, `VER-09`), `gaveUp`, `quizWindowEnd`
- `requestAppeal` unchanged; `appealWon(regrade, others)` (`APL-08`); `daysAround(setup, days, now)` adds the day after the last snapshot, so a verdict just after midnight has a day

### Task 2: Verifiers and AI
- `fetchCommits(repo, author, since, until, token?)` with files and patches, `matchesGlob`
- `generateStructured` takes `images`; `createModelChain(keys, mode, except?)`
- Prompts `grade-text@1`, `grade-image@1`, `task-quiz@1`

### Task 3: Database — `20261228150000_grading.sql`
- `submissions`: `verify`, `results`, `grade_after`; `quizzes`: `responses`, `question_started_at`, `model`, `prompt_version`; `appeals.retry_after`
- `load_work(p_user_id)`, `save_work(p_contract_id, p_revision, p_patch)`, `due_grading(p_now, p_limit)`; service role only; pgTAP

### Task 4: API — `apps/api/src/work/` and `routes/tasks.ts`
- `work-store.ts` (state, patch, quiz, results), `submit.ts` (evidence), `grade.ts` (AI, quiz, decision, variant, appeal), `sweep.ts` (cron)
- Variant tasks reuse `offerCandidates` and `templateTask` through a function taken out of `plan-day.ts`

### Task 5: Live run, review, PR
- LeetCode, GitHub and Gemini for real where possible; quiz and grading through the local API with a signed-in user; independent review; PR stacked on M8
