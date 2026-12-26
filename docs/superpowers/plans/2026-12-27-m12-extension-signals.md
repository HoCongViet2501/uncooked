# M12 Extension: phiên làm và tín hiệu — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** During a session the extension notices off-task sites, tells the server, and shows Chef's notices; a missing browser leaves a trace.

**Architecture:** Core decides what is off-task and which notices are due, from the M11 snapshot. The extension keeps reports until a sync takes them. `/ext/sync` applies them through the same `change()` loop as every task action, and counts as heartbeat.

**Spec:** docs/rules-spec.md §10, §17, §23 (`SIG-*`, new); docs/plan.md §13, §14; docs/decisions.md (M12).

## Global Constraints
- Rules only in core; constants only in packages/config; texts only in packages/voice (vi, en), no praise, no emoji.
- No unknown host, title or URL leaves the browser. Nothing of this goes to an LLM.
- Tokens: hash only on the server, never logged.
- No active contract: no notice, no uninstall page.

## Review Focus
- The same off-task visit seen twice: redirect events, reload, back button, two browsers, a retry after a lost answer.
- A report that arrives after the session was handed in, voided or replaced by a new one.
- Offline during a session; the worker killed between recording and sending.
- A browser that starts after hours: no flood of old notices.
- Emergency unlock and allowed domains during a session.
- Two devices: heartbeat gap must not come from the idle one.

## Tasks

### Task 1: Core
- `EXTENSION.{OFFTASK_REPEAT_MIN, OFFTASK_BATCH, NOTICE_FRESH_MIN, DAY_NOTICE_HOURS}`
- `signals.ts`: `offTask(snapshot, alwaysAllow, host, now): { sessionId, domain } | null` (`SIG-01`); `isRepeat(seen, report): boolean` (`SIG-03`); `reportOffTask(state, blacklist, seen, reports, now): Output<S> & { accepted }` (`SIG-04`, `SIG-05`); `notices(snapshot, now): Notice[]` (`SIG-07`, `SIG-08`)
- `EnforcementSnapshot.settled: { date, at } | null`

### Task 2: Database
- `device_seen(p_token_hash, p_incognito, p_now)` returns device, user and the heartbeat before; `connect_device` also takes the uninstall hash; `save_work` stores `violations`; pgTAP

### Task 3: API
- `WorkStore.offTaskOf(sessionId)`, `DeviceStore.seen` with `heartbeatBefore`, `recordGap`; `/ext/sync` takes `offTask`; `/me/devices` returns `uninstallToken`; the snapshot has sessions that ended lately and `settled`; the task state has the number of violations and whether the last session was voided

### Task 4: Voice
- `notice(locale, notice, board)`; strings for the web

### Task 5: Extension
- Engine: record, send, mark as sent, count; notices once per key; uninstall page; permission `notifications`, icon; blocked page marks its own address

### Task 6: Web
- Passes the uninstall token on; notice without extension or incognito (`SIG-10`); violations of the session on the task page

### Task 7: Proof
- e2e, live run with the real stack, planted defects, independent review, fixes, PR
