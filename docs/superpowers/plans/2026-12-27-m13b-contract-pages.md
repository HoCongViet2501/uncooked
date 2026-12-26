# M13b Contract pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** The user sees and changes the contract on the web: terms, protected hours, rest and sick days, lockdowns, time zone.

**Architecture:** One loader (`load_terms`) and one writer (`save_terms`, revision guarded, a patch with optional parts). Routes under `/contract` load, ask core, save, and answer with a fresh view. Two pages, `/app/contract` and `/app/time-off`.

**Spec:** docs/rules-spec.md §11, §12, §13, §16, §25 (`TERM-*`, new); docs/decisions.md (M13b); docs/plan.md §14 (voice).

## Global Constraints
- Rules only in core, constants only in packages/config, texts only in packages/voice (vi, en; no praise, no emoji).
- `search_path = ''`, execute for `service_role` only; every query names the user.
- Every answer that changes locks is followed by `extension.sync()` on the page.

## Review Focus
- Two tabs, and a change that takes effect between preview and sending.
- A sick day while the plan of today is being made, or while a submission is being graded.
- A westward time zone change: the hours that belong to no day.
- Leaving whitelist mode; a site that is in both lists; a study site that gets blocked.
- A window whose removal is pending and that the user wants back.
- Zones with other names but the same time; a browser with an unknown zone.

## Tasks

### Task 1: Core and config
- `TERMS` in packages/config
- `terms.ts`: `projectedTerms(input: ChangeInput): ContractTerms`; `editTerms(input: ChangeInput, edit: TermsEdit, ctx: { appHosts: string[] }, now): Result<Output<ContractChange[]>, …>` (`TERM-04`, `06`, `07`), then `requestChange`
- `checkTimezoneMismatch(profileTz, deviceTz, now)`, by offsets (`TZ-03`)

### Task 2: Database
- `load_terms(p_user_id, p_now)`, `save_terms(p_contract_id, p_revision, p_patch)`; `load_work` with the rest days of the whole month (`REST-06`); `load_locks` with `tz` (`EMG-11`); pgTAP

### Task 3: API
- `contract/terms-store.ts`, `contract/feasibility.ts` (shared with `apply-changes`), `routes/contract.ts`; tests

### Task 4: Web
- API client, `/app/contract`, `/app/time-off`, time zone banner in the layout, navigation; strings vi and en; tests

### Task 5: Proof
- Full checks, planted defects, Playwright against the local stack, independent review, PR
