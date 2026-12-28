# M14b Weekly Report — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Every Monday the user finds last week in numbers, when the goal will be reached at this speed, and what the leisure time was worth.

**Architecture:** The hourly job loads contracts whose Sunday is settled, core turns facts into numbers, one call stores all of them. A page lists them; the sentence comes from packages/voice.

**Spec:** docs/rules-spec.md §27 (`REP-*`, new); docs/decisions.md (M14b); docs/plan.md §14, §19.

## Global Constraints
- Rules only in core, constants only in packages/config, texts only in packages/voice (vi, en; no praise, no emoji).
- No LLM: usage of the device never leaves the server (CLAUDE.md rule 11).
- At most 50 subrequests per hourly run.

## Review Focus
- The first, partial week; a week of rest days only; a week in which the server was down.
- A Sunday settled late; a second run at the same time; a contract that ends in between.
- A time zone change in the week; the deadline changed by a pending or an applied change.
- Speed 0, estimate used up, no estimate, a goal decades away.
- Debts paid after their week; tasks replaced by an appeal (more passed than planned).

## Tasks

### Task 1: Core, config, voice
- `REPORT`; `weeklyReport(input: WeekInput): WeekReport`; voice `weeklyReport(locale, report)`

### Task 2: Database
- `load_week_ends(p_now, p_limit)`, `save_reports(p_rows)`; pgTAP

### Task 3: API
- `jobs/report-store.ts`, `jobs/weekly-reports.ts` in the hourly run; `GET /me/reports`

### Task 4: Web
- `/app/report`, navigation; strings vi and en; tests

### Task 5: Proof
- Full checks, planted defects, browser, independent review, PR
