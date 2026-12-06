# Decisions

Short log of decisions: date, decision, reason. Newest first.

## 2026-12-06 — M1 monorepo

| Decision | Reason |
|---|---|
| Start M1 while M0 Phase B (user-driven measurements) is still open | M1 uses no spike result; Phase B only waits on user actions |
| Internal packages export TypeScript source (`exports` → `src/index.ts`), no build step | Vite, Wrangler and WXT all bundle TS; no build output that can drift |
| TypeScript `latest` (7.x) unless WXT/Vite tooling breaks; fall back to 6.x then | Native compiler; some tools may still need the old compiler API |
| Time-of-day constants stay as `"HH:mm"` strings with the spec names (`EARLIEST_WINDOW_START`, `SETTLE_LOCAL_TIME`) | Matches `rules-spec.md` §1 one-to-one; core parses them with Luxon |
| `ALWAYS_ALLOW` (`packages/config/blocking.ts`) moves to M11 | It depends on per-environment origins; M1 only needs §1 constants |
| Extension popup uses React via `@wxt-dev/module-react` | Popup and blocked page (M11) share React with the web app |
| React tests use `react-dom/server` `renderToString` | Enough for hello pages; no jsdom or testing-library yet |
| Dependencies outside the chosen-library list: `@vitejs/plugin-react` (React support for Vite), `@wxt-dev/module-react` (React support for WXT), `@cloudflare/workers-types` (Workers types), `@types/react`, `@types/react-dom`, `@types/node` (types only) | Required glue for the chosen libraries; no runtime alternatives |

## 2026-12-06 — Tooling

| Decision | Reason |
|---|---|
| Use Biome for lint and format instead of ESLint + Prettier | One dependency instead of about six and one root `biome.json` for the monorepo. It covers the rules we need (`noExplicitAny`, `noDefaultExport`, hook deps, floating promises). Strict `tsc` covers the deeper type-aware checks |
| Node 22 LTS (`.nvmrc`) | Node 20 is end-of-life and current Wrangler requires Node ≥ 22.12 |

## 2026-12-05 — rules-spec v3, plan v0.5 (second review)

| Decision | Reason |
|---|---|
| Quota uses the nominal window length from the weekly schedule; real instants come from Luxon (`QUOTA-14`, `QUOTA-15`) | With real lengths, DST days would give 0-minute or 2-hour windows and change the quota |
| On a timezone change, drop every window that starts before the new day's start, including windows that cross it (`TZ-07`) | Cutting windows short would change the quota mid-rule; dropping them is simple and predictable |
| Add `submitted → cancelled` (sick day, bankruptcy) and `cancel_reason = appeal`; a verdict that arrives for a cancelled task is ignored | The state table had no transition for tasks waiting on grading, or for variants cancelled by an appeal |
| Winning an appeal on a debt task writes ledger `−1 reason=paid` (`APL-06`) | The open debt count drops by 1, so the ledger must too, to keep `DEBT-08` true |
| A lockdown with an empty whitelist is valid; the UI warns first (`LOCK-05`) | A voluntary lockdown that leaves only the app and the task's domains open is a legitimate strong choice |
| `PLAN_SPREAD_MIN` 45 → 30 | 15 min grace + 45 min spread ended exactly at 01:00, the earliest window start, leaving no margin |
| Rollover is a state machine on `day_plans`, run by a 5-minute cron | An hourly cron misses +5:30/+5:45 offsets, and a single Worker run cannot wait 15 min or spread calls over 30 min |
| Core computes the effective contract from changes with `effective_at ≤ now`; `apply-changes` only writes to the DB (`CHG-11`) | Relaxations must take effect exactly on time, not up to an hour late |
| Removing or shrinking protected hours applies immediately (`CHG-09`) | It only allows more windows; adding windows is still subject to the `CHG` rules |
| Monthly rest-day limits count by the month of the rest day (`REST-10`) | One unambiguous rule; requests near a month boundary are counted where the day falls |
| Heartbeat gaps are detected when a heartbeat arrives, plus by the watchdog for ongoing gaps (`HB-05`) | With only `last_heartbeat_at`, a gap that ended between two watchdog runs would be missed |
| Every user-data table has a `user_id` column | RLS uses `user_id = auth.uid()` directly, without joins through `contracts` |
| `violations` gets `window_date`, `window_id`, `gap_started_at`, a nullable `session_id`, and partial unique indexes | Enforces "at most once per window" and "once per gap" in the DB |

## 2026-12-05 — rules-spec v2, plan v0.4 (first review)

| Decision | Reason |
|---|---|
| All time ranges are half-open `[start, end)`; "at most N" means ≤ N | Removes boundary ambiguity (e.g. `EMG-03`, adjacent windows) |
| "Quota met" counts submissions with `submitted_at < T(D)` that pass within the 15-min grace | Fixes the conflict between `passed_at` and `SETTLE-07` |
| Day planning runs right after settlement and stores a per-day snapshot in `day_plans` (`PLAN-*`); earliest window 01:00 | Quota and windows must not change during a day; tasks must exist before the first window |
| Schedule-group changes take effect at day boundaries; blocking-group changes apply instantly (tighten) or after 72 h (relax) | A mid-day schedule change would create debt for tasks that were never planned |
| Blacklist always required; whitelist mode only applies in `WINDOW_LOCK` and `LOCKDOWN_WHITELIST`; `ALWAYS_ALLOW` is always open | `DEBT_LOCK` needs a blacklist to act on; the user must always be able to reach the app |
| A day with an emergency unlock always ends with streak 0 | Avoids reset-then-+1 on the same day |
| The appeal window closes at settlement; a day is never re-settled | Keeps settlement final and simple |
| Start reminders and `late_start` are per window, not per task; starting a debt task counts | Debt-first rules made per-task reminders unfair |
| Add `debt_since`, inherited by variants, to order debts | "Oldest debt first" needs a stable key |
| Timezone change takes effect at the old day's settlement mark; any gap belongs to no day | Avoids overlapping or missing days when moving east or west |
| `LAST_WARNING` is exempt from the notification filter, at most once per contract, idempotent by `(contract_id, kind)` | `HB-02` otherwise blocked its own email |
| Feasibility formula spelled out (`restDays = 2 × days / 30`, fractional) | The earlier wording was ambiguous |
