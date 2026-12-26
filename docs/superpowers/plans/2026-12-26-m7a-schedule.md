# M7a — Schedule and feasibility: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [x]`) syntax.

**Goal:** Onboarding steps 5 and 6: the user saves weekly windows and protected hours, the AI estimates the hours needed, and an infeasible plan is refused with a way out.

**Architecture:** Core validates and decides; the API parses, calls core and stores through SQL functions; the web page previews hours and tasks with the same core functions. The AI estimate lives on the placement row.

**Tech Stack:** as the repo; no new dependency.

**Spec:** `docs/rules-spec.md` v3.7 (§2, §15, `ONB-04`, `ONB-11` to `ONB-13`), `docs/decisions.md` "M7a schedule and feasibility", `docs/plan.md` §7.

## Global Constraints

- CLAUDE.md rules 1–8; every string in vi and en; no praise, no emoji.
- Limits in `packages/config`: `SCHEDULE_LIMITS = { MAX_WINDOWS: 112, MAX_PROTECTED: 112, MAX_LABEL: 40 }`.
- Estimate output: `minHours`, `maxHours` (0 < min ≤ max ≤ 5000, max ≤ 3 × min), `why` (≤ 300 characters).

## Review Focus

1. Schedule saved, then the goal is confirmed again in another tab: placement and estimate vanish; the saved windows stay and the step returns to `sources`/`placement`.
2. The estimate call is slow and the placement is replaced meanwhile: the estimate must not be stored on the new test.
3. Sleep 23:00–06:00 on Sunday wraps to Monday; a Monday 05:00 window must be refused.
4. Days pass between saving and returning: feasibility is recomputed with today's date and may turn into `reject`.
5. The AI is down: the saved schedule must survive and the user can ask again.

## Tasks

### Task 1: Core — `ONB-04`, `ONB-11`, `ONB-12`, `ONB-13`

**Files:** `packages/core/src/schedule-step.ts` (new) + test, `sources.ts` (step), `placement.ts` (`checkPlacementStep`), `feasibility.ts`, `index.ts`; `packages/config/src/schedule.ts`.

**Produces:**
- `OnboardingStep` gains `"blocking"`; `onboardingStep(progress & { scheduleAccepted: boolean })`.
- `splitOvernight<T extends ProtectedBlock>(blocks: T[]): Result<T[], "INVALID_TIME">`
- `checkSchedule(input: { windows: ScheduleWindow[]; protectedBlocks: ProtectedBlock[] }): Result<{ protectedBlocks }, "SCHEDULE_EMPTY" | ScheduleError>`
- `assessPlan(input: { estimate, schedule, protectedBlocks, deadline }, ctx: { now, tz }): Result<Feasibility & { shortHours: number; feasibleFrom: LocalDate | null }, "INVALID_ESTIMATE">`
- `extendDeadline(current: LocalDate, next: LocalDate, ctx): Result<LocalDate, "DEADLINE_NOT_LATER" | "INVALID_DEADLINE" | "DEADLINE_TOO_SOON" | "DEADLINE_TOO_FAR">`
- `stretchRoadmap<T>(weeks: T[], samePhase: (a: T, b: T) => boolean, totalWeeks: number): Result<T[], "INVALID_PHASES">`

- [x] RED tests named by ID, GREEN, commit.

### Task 2: AI — `feasibility@1`

**Files:** `packages/ai/src/prompts/feasibility.ts` + test, `index.ts`. **Produces:** `buildFeasibilityPrompt(input)`, `HoursEstimate`, `FEASIBILITY_PROMPT_VERSION`. The prompt holds the goal without its deadline, the level, weak areas, chapters, roadmap phase titles and `effortModel`.

- [x] RED/GREEN, live measurement over the three playbooks, commit.

### Task 3: Database

**Files:** migration `20261226180000_schedule_step.sql`, `supabase/tests/schedule_step.test.sql`, `packages/db` types. `assessments.estimate jsonb`; `save_schedule(p_user_id, p_contract_id, p_windows, p_blocks) returns boolean`; `extend_deadline(p_user_id, p_contract_id, p_old_deadline, p_goal, p_weeks) returns boolean`. Both lock the draft row, return false when it is no longer that draft, and are executable only by `service_role`.

- [x] Tests, migration, types, commit (CI runs them while Docker hangs).

### Task 4: API

**Files:** `apps/api/src/schedule-store.ts`, `routes/schedule.ts`, `schedule.test.ts`, wiring in `app.ts`, `index.ts`, `ai.ts`, `/me`. `GET/PUT /onboarding/schedule`, `POST /onboarding/schedule/estimate`, `PUT /onboarding/schedule/deadline`.

- [x] RED/GREEN, commit.

### Task 5: Web

**Files:** `pages/SchedulePage.tsx`, `pages/scheduleView.ts`, `pages/schedule.test.tsx`, `routes/onboarding.schedule.tsx`, `sourcesView.ts` (`stepPath`, `pageOpen`), `lib/api.ts`, `packages/voice/src/ui/{vi,en}.ts`; the placement result links to the schedule.

- [x] RED/GREEN, commit.

### Task 6: Manual run, opus review, fixes, docs, PR

- [ ] Full suite, manual run (needs Docker), review, PR stacked on #10 with base `main`.
