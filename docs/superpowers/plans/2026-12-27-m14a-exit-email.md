# M14a Exits and Email — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** A user can end the contract, removing the extension ends it, and the one last warning email goes out.

**Architecture:** Core decides (`terminateContract`, `exitViaUninstall`, `canSend`, new `exitFacts`). One store loads and ends a contract, by user or by uninstall token. The hourly job sends the outbox through one HTTP call per mail.

**Spec:** docs/rules-spec.md §17, §26 (`OUT-*`, new); docs/decisions.md (M14a); docs/plan.md §14, §15.

## Global Constraints
- Rules only in core, constants only in packages/config, texts only in packages/voice (vi, en; no praise, no emoji).
- `execute` on the SQL functions for `service_role` only. No address, no text and no token in a log.
- After a contract ended nothing is sent, except its last warning.

## Review Focus
- An uninstall link from the browser history, opened again after a new contract was signed.
- Two browsers: one removed, both removed one after the other, one silent for days.
- Ending while a submission is graded, a day is settled, or in a lockdown.
- A mail whose answer was lost; the free quota used up; a wrong key; an address that is not confirmed.
- The page `/exit` without a session, offline, opened twice, with rubbish after `#`.
- A user without a contract: every page under `/app`.

## Tasks

### Task 1: Core, config, voice
- `RULES.EXIT_FACTS_DAYS`, `EMAIL`; `exitFacts(work, now): ExitFacts`; `exitViaUninstall(state, { tokenValid, otherSeenAt }, now)`
- voice: `exitPhrase(locale)`, `lastWarning(locale, facts, "before" | "after")`, `lastWarningEmail(locale, facts)`

### Task 2: Database
- `exit_work`, `load_exit`, `end_contract`, `confirmed_email`, `claim_emails`, `finish_emails`; columns `notifications.tried_at`; pgTAP

### Task 3: API
- `contract/exit-store.ts`, `routes/exit.ts` (`GET /contract/exit`, `POST /contract/terminate`, `POST /exit`); `jobs/outbox-store.ts`, `jobs/send-emails.ts`, `email/resend.ts`; `EMAIL_FROM`; tests

### Task 4: Web
- `/app/end`, `/exit`, record without a contract, navigation; strings vi and en; tests

### Task 5: Proof
- Full checks, planted defects, browser, independent review, PR
