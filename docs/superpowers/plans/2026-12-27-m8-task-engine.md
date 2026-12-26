# M8 Task Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every night each active contract is settled and gets tomorrow's tasks, written by AI from real candidates or by a template when AI fails.

**Architecture:** Core picks slots, candidates and the template plan (`planner.ts`) and settles days (existing). `packages/ai` writes and validates the plan. `apps/api/src/jobs` runs from cron through two stores: `state-store.ts` (settlement) and `plan-store.ts` (planning, pools).

**Tech Stack:** TypeScript, Zod, Luxon, Supabase (plpgsql, pgTAP), AI SDK, Workers cron, Vitest.

**Spec:** `docs/rules-spec.md` v3.9 (`PLAN-01` to `PLAN-12`, `SETTLE-*`, `BANK-*`), `docs/plan.md` §11, §17, §18, `docs/decisions.md` (2026-12-27 M8).

## Global Constraints

- Core has no I/O, clock or randomness. Tunables live in `packages/config/src/planner.ts`.
- The LLM only picks candidate ids; code builds every URL (`candidateUrl`). Outside text is data in prompts.
- Quiz answers go to `quizzes` only, never to a log or client.
- `pool_candidates` has RLS and no client grants. New functions: `service_role` only.
- No device usage data in prompts (rule 11). No paid service.

## Review Focus

1. Two cron runs overlap, or a write happens between load and save: nothing is settled, planned or debited twice.
2. The service was down for several days: days are settled one after another, unplanned days cost nothing.
3. Every AI model fails or answers with unknown ids or links: the user still has exactly `quota` tasks.
4. Pools are empty or exhausted: tasks are still produced, repeats come last.
5. Hostile text in a repository description or PDF outline reaches neither a URL nor an instruction.

### Task 1: Core planner (`packages/core/src/planner.ts`, `packages/config/src/planner.ts`)

**Produces:** `planSlots(day)`, `targetDifficulty(level, history, date)`, `eligibleCandidates(input)`, `templatePicks(input)`, `planDue(day, now)` → `"settle" | "guard" | "plan" | null`; `rolloverStep` settles an unplanned day with quota 0.

- [ ] Tests `PLAN-06` to `PLAN-09`, `PLAN-11`, `PLAN-12` fail, then pass.

### Task 2: Pools (`packages/verifiers/src/pools.ts`, `packages/playbooks/src/pools.ts`)

**Produces:** `fetchProblemsByTag(tag)`, `fetchTrendingModels()`, `fetchTopRepos(today)`, `candidateUrl(source, id)`, `FALLBACK_CANDIDATES`, `isRecallType(type)`.

- [ ] Client tests with recorded fixtures (filters, schema changes, bad ids), then code.

### Task 3: Planner prompt and template texts

**Files:** `packages/ai/src/prompts/plan.ts`, `packages/voice/src/task-templates.ts`.

**Produces:** `buildPlanPrompt(input)`, `planSchema(input)`, `PLAN_PROMPT_VERSION = "day-plan@1"`, `templateTask(typeId, title, minutes, locale)`.

- [ ] Test `PLAN-10`: wrong count, unknown id, wrong pair, repeated pair, timebox, URL, quiz shape.

### Task 4: Database (`supabase/migrations/20261228090000_task_engine.sql`)

**Produces:** `pool_candidates`, `contracts.revision`, `due_days`, `load_settlement`, `save_settlement`, `claim_plan`, `save_plan`, `replace_pool`; pgTAP `task_engine.test.sql`.

### Task 5: Jobs (`apps/api/src/jobs/*.ts`, `index.ts` `scheduled`, `wrangler.toml` crons)

- [ ] Tests with fake stores for Review Focus 1 to 4; then code.

### Task 6: Verification

- [ ] Full suite; local run: sign in the browser, trigger cron, check rows; AI measured with real models; opus review; PR.
