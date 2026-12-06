# @repo/core

Pure rule functions for Uncooked. `docs/rules-spec.md` is the source of truth; every rule ID has a test whose name starts with that ID.

## Shape

- Every function takes `now` (an ISO-8601 UTC instant) and the relevant zone as parameters. Core never reads the clock, never uses randomness and never does I/O.
- State transitions return `{ state, events }`. Business errors return `{ ok: false, code }` and never throw.
- Records created by core (ledger rows, variant tasks, lockdowns, unlocks, sessions, change records) have no `id`. The database assigns it.

## Contract with the API

The API loads data, calls core, writes the returned state and turns events into notifications. To keep the rules correct, it must:

1. **Persist core's output before the next core call.** Insert new records (especially variant tasks from `applyVerdict`) and pass them back with their `id`. Functions that need an id throw if a task has none. That is a programming error, not a business outcome.
2. **Write due signals idempotently by `key`.** `REMIND_START`, `IDLE_REMIND`, `PLAN_MISSING` and `VIOLATION` events (`late_start`, `heartbeat_gap`, `off_task`) carry a `key`. Core does not remember what it already emitted, so the same signal is returned on every call while it is due. Insert with `ON CONFLICT DO NOTHING` on `(user_id, kind, key)`.
3. **Pass every day snapshot a rule may need.** Verdicts and appeals need the snapshot of the task's day and the snapshot containing the verdict time (`ctx.days`). Heartbeat checks need the snapshots that overlap the gap. Use `dayFor(at, days)` to pick the day for an instant.
4. **Pass raw history, not derived values.** Give core the base contract terms plus every change record, the base timezone plus every timezone change, and all rest days. Core computes the effective contract, the zone at a given instant and whether a day is a rest day. Do not compute these in the API.
5. **Filter outgoing notifications with `canSend`** right before sending. That filter applies the exit rules (`EXIT-04`).
6. **Pass the zone in force now where a function takes `tz`.** `requestChange`, `requestRestDay` and `cancelRestDay` take the user's current zone; get it with `timezoneAt(base, changes, now)` rather than reading the profile.
7. **Treat a retry's business error as success when the first call already succeeded.** Repeated calls never change state, but some return an error on the second call: `submitTask` (`NOT_IN_SESSION`), `confirmEmergency` (`NOT_FOUND`), `requestChange` (`NO_CHANGE`), `requestAppeal` (`APPEAL_LIMIT`). `recordOffTask` is not idempotent: deduplicate extension reports with a client event id before calling it.
