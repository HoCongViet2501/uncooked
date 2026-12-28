# M11 Extension: lõi — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** A browser connected from the web app blocks what the contract says, also offline, shows why on its own page, counts leisure minutes, and the user can open everything for 15 minutes after a wait.

**Architecture:** The API returns a snapshot of the rows core needs. `packages/core` turns snapshot + time into status, policy and end of the lock. The extension is a thin shell: storage, an alarm every minute, DNR rules, tabs. The web app connects it and hosts the emergency unlock.

**Spec:** docs/rules-spec.md §8, §9, §22 (`EXT-*`, new); docs/plan.md §13, §18; docs/spikes.md S2; docs/decisions.md (M11).

## Global Constraints
- Rules only in core; constants only in packages/config; strings only through packages/voice (vi, en), no praise, no emoji.
- Zod on every message, stored value and answer in the extension, the web and the API.
- No full URL leaves the browser or is stored; only a host, and only on the blocked page.
- The device token is never logged, never in a URL, stored on the server only as a hash.
- Tables: RLS on, writes through the API only; token hash not readable by clients.

## Review Focus
- The service worker is killed at any moment; two events arrive at once.
- Offline for a day, a wrong computer clock, a sleeping laptop.
- Another website sends messages, or links to the blocked page with a forged domain.
- Two browsers of one user; two users on one browser.
- Contract ends, or the token is refused, while tabs are blocked.
- Incognito windows.

## Tasks

### Task 1: Core
- `packages/config`: `EXTENSION = { MAX_DEVICES: 10, SYNC_MIN: RULES.HEARTBEAT_INTERVAL_MIN, OFFLINE_HOURS: 48 }`, `SIGN_IN_HOSTS`, `EXTENSION_KEY`, `EXTENSION_ID`
- `snapshot.ts`: `EnforcementSnapshot`; `enforceAt(snapshot, alwaysAllow, now): { status; policy; date; endsAt; usedMin }`; `snapshotDays(setup, days, now): DaySnapshot[]` (`EXT-04`, `EXT-05`); `countsAsLeisure(tabs, snapshot, alwaysAllow)` (`EXT-06`)
- `emergency.ts`: `emergencyView(state, now)` (`EMG-11`)

### Task 2: Database
- Migration `20261229090000_extension.sql`: `devices.token_hash`, `devices.last_sync_at`, `device_usage`; functions `connect_device`, `load_locks`, `record_budget`, `save_unlock`; pgTAP `extension.test.sql`; types

### Task 3: API
- `POST /me/devices`, `POST /ext/sync`, `GET|POST /unlock/emergency`, `POST /unlock/emergency/confirm`

### Task 4: Extension
- `src/`: `schemas.ts`, `rules.ts`, `engine.ts` (ports injected), `platform.ts`; entrypoints `background.ts`, `blocked/`, `popup/`

### Task 5: Web
- `lib/extension.ts` (messages), connect in onboarding step 7 and under `/app`, `/app/unlock`, sync after each task action

### Task 6: e2e with the built extension, live run, independent review, PR (stacked on M10)
