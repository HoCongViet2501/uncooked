-- Hourly jobs and outbox (M13a, JOB-01 to JOB-07).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- j1: active. j2: active, has never had a browser. j3: ended.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || n)::uuid, n || '@jobs.local' from unnest(array['f1', 'f2', 'f3']) n;
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
    commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
  select ('10000000-0000-0000-0000-0000000000' || n)::uuid, ('00000000-0000-0000-0000-0000000000' || n)::uuid,
    'dev-leetcode', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist',
    (case n when 'f3' then 'terminated' else 'active' end)::public.contract_status, '2039-12-30T03:00Z'
  from unnest(array['f1', 'f2', 'f3']) n;
insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, windows, quota, quota_ref, planned_at, settled_at)
  select c.id, c.user_id, d::date, 'Asia/Ho_Chi_Minh', d - interval '7 hours', d + interval '17 hours',
    jsonb_build_array(jsonb_build_object('id', '20000000-0000-0000-0000-0000000000f1', 'start', '20:00', 'end', '21:00',
      'startsAt', d + interval '13 hours', 'endsAt', d + interval '14 hours', 'tasks', 1)),
    1, 1, d - interval '6 hours', case when d < '2040-01-05Z' then d + interval '18 hours' end
  from public.contracts c, generate_series('2040-01-02Z'::timestamptz, '2040-01-05Z', '1 day') d
  where c.id::text like '10000000-%f_';
create function pg_temp.c(n text) returns uuid language sql as $$ select ('10000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.u(n text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || n)::uuid $$;

-- JOB-01: due changes. x1 is due, x2 is cancelled, x3 is for later, x4 was applied.
insert into public.contract_changes (id, contract_id, user_id, ops, change_group, kind, requested_at, effective_at, applied_at, cancelled_at)
  select ('30000000-0000-0000-0000-0000000000' || x.n)::uuid, pg_temp.c(x.k), pg_temp.u(x.k), '[]', 'schedule', 'relax', '2040-01-01T00:00Z', x.at::timestamptz, x.applied::timestamptz, x.cancelled::timestamptz
  from (values ('a1', 'f1', '2040-01-04T17:00Z', null, null), ('a2', 'f1', '2040-01-04T17:00Z', null, '2040-01-02T00:00Z'),
    ('a3', 'f1', '2040-01-09T17:00Z', null, null), ('a4', 'f2', '2040-01-02T17:00Z', '2040-01-02T17:00Z', null),
    ('a5', 'f3', '2040-01-04T17:00Z', null, null)) x(n, k, at, applied, cancelled);
insert into public.contract_changes (id, contract_id, user_id, ops, change_group, kind, requested_at, effective_at)
  values ('30000000-0000-0000-0000-0000000000a6', pg_temp.c('f1'), pg_temp.u('f1'), '[]', 'blocking', 'relax', '2040-01-01T00:00Z', '2040-01-04T17:00Z');
insert into public.tasks (contract_id, user_id, date, task_type, title, timebox_min, status, passed_at) values
  (pg_temp.c('f1'), pg_temp.u('f1'), '2040-01-03', 'lc_solve', 'done', 30, 'passed', '2040-01-03T13:30Z'),
  (pg_temp.c('f1'), pg_temp.u('f1'), '2040-01-04', 'lc_solve', 'not done', 30, 'failed', null),
  (pg_temp.c('f1'), pg_temp.u('f1'), '2040-01-05', 'lc_solve', 'today', 30, 'passed', '2040-01-05T13:30Z');
insert into public.protected_blocks (contract_id, user_id, weekday, start_time, end_time) values (pg_temp.c('f1'), pg_temp.u('f1'), 1, '08:00', '17:00');
insert into public.assessments (contract_id, user_id, kind, items, result, estimate)
  values (pg_temp.c('f1'), pg_temp.u('f1'), 'placement', '[]', '{}', '{"minHours": 10, "maxHours": 20, "why": "w", "model": null, "promptVersion": null}');
create function pg_temp.changes(p_now text) returns setof jsonb language sql as $$
  select x from jsonb_array_elements(public.load_due_changes(p_now::timestamptz, 1000)) x where x ->> 'contractId' like '10000000-%f_'
$$;
select is_empty($$ select pg_temp.changes('2040-01-04T16:59Z') $$, 'JOB-01: nothing is due yet');
select results_eq($$ select x ->> 'contractId', x -> 'protectedBlocks', x -> 'estimate' ->> 'maxHours', jsonb_array_length(x -> 'changes') from pg_temp.changes('2040-01-04T17:00Z') x $$,
  $$ values (pg_temp.c('f1')::text, '[{"weekday": 1, "start": "08:00", "end": "17:00"}]'::jsonb, '20', 4) $$,
  'JOB-01, JOB-07: a contract with a due change, with all core needs; an ended one never');
select results_eq($$ select (w ->> 'hours')::numeric, (w ->> 'quota')::int, (w ->> 'passed')::int from pg_temp.changes('2040-01-04T17:00Z') x, jsonb_array_elements(x -> 'worked') with ordinality as e(w, i) order by 3, 2 $$,
  $$ values (1::numeric, 1, 0), (1, 1, 0), (1, 1, 1) $$, 'JOB-02: the hours of settled days, with what passed');
savepoint worked;
update public.day_plans set planned_at = null where contract_id = pg_temp.c('f1') and date = '2040-01-02';
update public.day_plans set windows = jsonb_set(windows, '{0,tasks}', '0') where contract_id = pg_temp.c('f1') and date = '2040-01-03';
select is((select jsonb_array_length(x -> 'worked') from pg_temp.changes('2040-01-04T17:00Z') x), 1, 'JOB-02: but not without a plan, nor windows without tasks');
rollback to savepoint worked;
select is(public.load_due_changes('2040-01-04T17:00Z', 0), '[]'::jsonb, 'the limit holds');
create function pg_temp.save(p_revision integer) returns boolean language sql as $$
  select public.save_changes(pg_temp.c('f1'), p_revision, '{30000000-0000-0000-0000-0000000000a1,30000000-0000-0000-0000-0000000000a5,30000000-0000-0000-0000-0000000000a6}', '2040-01-04T17:07Z', '{"verdict": "ok"}')
$$;
select is(pg_temp.save(3), false, 'another revision is refused');
select is(pg_temp.save(0), true, 'JOB-01: stored');
select is(pg_temp.save(0), false, 'and it is a new revision');
select results_eq($$ select right(id::text, 2), applied_at, feasibility ->> 'verdict' from public.contract_changes where id::text like '30000000-%' and applied_at > '2040-01-03Z' order by 1 $$,
  $$ values ('a1', '2040-01-04T17:07Z'::timestamptz, 'ok'), ('a6', '2040-01-04T17:07Z', null) $$, 'JOB-01, JOB-02: only the changes of this contract, and the check only with the schedule');
select is_empty($$ select pg_temp.changes('2040-01-04T17:10Z') $$, 'JOB-01: a cancelled change, or one that is marked, is not due');
select is(public.save_changes(pg_temp.c('f1'), 1, '{30000000-0000-0000-0000-0000000000a1}', '2040-01-04T18:07Z', null), true, 'marking it again');
select is((select applied_at from public.contract_changes where id = '30000000-0000-0000-0000-0000000000a1'), '2040-01-04T17:07Z', 'changes nothing');
select is(public.save_changes(pg_temp.c('f3'), 0, '{30000000-0000-0000-0000-0000000000a5}', '2040-01-04T17:07Z', null), false, 'JOB-07: never for an ended contract');

-- JOB-03: silent contracts. j1 has two browsers, one of them silent for long.
insert into public.devices (id, user_id, last_heartbeat_at) values
  ('90000000-0000-0000-0000-0000000000f1', pg_temp.u('f1'), '2039-12-31T00:00Z'),
  ('90000000-0000-0000-0000-0000000000f2', pg_temp.u('f1'), '2040-01-02T12:00Z'),
  ('90000000-0000-0000-0000-0000000000f3', pg_temp.u('f3'), '2040-01-02T12:00Z');
create function pg_temp.silent(p_now text) returns table (k text, heartbeat text, dates text) language sql as $$
  select right(x ->> 'contractId', 2), left(x ->> 'lastHeartbeatAt', 16),
    (select string_agg(right(d ->> 'date', 2), ' ' order by d ->> 'date') from jsonb_array_elements(x -> 'days') d)
  from jsonb_array_elements(public.load_silent(p_now::timestamptz, p_now::timestamptz - interval '15 minutes', p_now::timestamptz - interval '72 hours', 2, 1000)) x
  where x ->> 'contractId' like '10000000-%f_' order by 1
$$;
select is_empty($$ select * from pg_temp.silent('2040-01-02T13:14Z') $$, 'JOB-03: silent, but no window was missed: most users at night');
select results_eq($$ select * from pg_temp.silent('2040-01-02T13:15Z') $$, $$ values ('f1', '2040-01-02T12:00', '02 03 04 05') $$,
  'JOB-03, SIG-06: a window that is missed since the latest heartbeat of all browsers, with the days since then');
savepoint silent;
update public.day_plans set windows = jsonb_set(windows, '{0,tasks}', '0') where contract_id = pg_temp.c('f1');
select is_empty($$ select * from pg_temp.silent('2040-01-05T13:15Z') where k = 'f1' $$, 'PLAN-12: a window without tasks is not missed');
rollback to savepoint silent;
update public.day_plans set planned_at = null where contract_id = pg_temp.c('f1');
select is_empty($$ select * from pg_temp.silent('2040-01-05T13:15Z') where k = 'f1' $$, 'EXT-05: nor one without a plan');
rollback to savepoint silent;
insert into public.violations (user_id, kind, gap_started_at, at) values (pg_temp.u('f1'), 'heartbeat_gap', '2040-01-02T12:00Z', '2040-01-02T14:00Z');
select is_empty($$ select * from pg_temp.silent('2040-01-03T13:59Z') $$, 'JOB-03: a gap that is stored needs no look; HB-02: nor one missed window');
select results_eq($$ select * from pg_temp.silent('2040-01-03T14:00Z') $$, $$ values ('f2', null::text, '02 03 04 05') $$, 'HB-02: without any heartbeat the signing counts');
select is_empty($$ select * from pg_temp.silent('2040-01-05T11:59Z') where k = 'f1' $$, 'HB-02: not before 72 hours');
select results_eq($$ select k from pg_temp.silent('2040-01-05T12:00Z') $$, $$ values ('f1'), ('f2') $$, 'HB-02: then again; JOB-07: never an ended contract');
savepoint gone;
update public.devices set last_sync_at = '2040-01-02T12:01Z' where user_id = pg_temp.u('f1');
select is_empty($$ select * from pg_temp.silent('2040-01-05T12:00Z') where k = 'f1' $$, 'JOB-04: not if a browser reached the server since');
rollback to savepoint gone;
update public.contracts set last_warning_sent_at = '2040-01-05T00:00Z' where id = pg_temp.c('f1');
select is_empty($$ select * from pg_temp.silent('2040-01-05T12:00Z') where k = 'f1' $$, 'EXIT-03: not after the last warning');
rollback to savepoint gone;
update public.devices set last_heartbeat_at = '2040-01-02T13:50Z' where id = '90000000-0000-0000-0000-0000000000f2';
update public.day_plans set windows = jsonb_set(windows, '{0,tasks}', '0') where contract_id = pg_temp.c('f1') and date = '2040-01-03';
update public.violations set gap_started_at = '2040-01-02T13:50Z' where user_id = pg_temp.u('f1');
select is_empty($$ select * from pg_temp.silent('2040-01-05T13:50Z') where k = 'f1' $$, 'HB-02: a window with a heartbeat in it is not missed');
rollback to savepoint gone;
update public.devices set last_heartbeat_at = '2040-01-03T14:30Z' where id = '90000000-0000-0000-0000-0000000000f2';
select is((select dates from pg_temp.silent('2040-01-05T12:00Z') where k = 'f1'), '03 04 05', 'days that ended before the heartbeat stay out');

-- JOB-06: the outbox.
create function pg_temp.queue(k text, p_kind text, p_key text) returns boolean language sql as $$ select public.enqueue_notification(pg_temp.c(k), p_kind, p_key, '{}') $$;
select is(pg_temp.queue('f1', 'WEEKLY_REPORT', '2040-01-01'), true, 'JOB-06: queued');
select is(pg_temp.queue('f1', 'WEEKLY_REPORT', '2040-01-01'), false, 'JOB-06: the same key once');
select is(pg_temp.queue('f1', 'WEEKLY_REPORT', '2040-01-08'), true, 'another key is another mail');
select is(pg_temp.queue('f3', 'WEEKLY_REPORT', '2040-01-01'), false, 'EXIT-04: nothing for a contract that is over');
select is(pg_temp.queue('f3', 'LAST_WARNING', null), true, 'EXIT-04: except the last warning');
select is(pg_temp.queue('f3', 'LAST_WARNING', null), false, 'EXIT-06: of which there is one');
select results_eq($$ select user_id, channel, status::text from public.notifications where contract_id = pg_temp.c('f3') $$,
  $$ values (pg_temp.u('f3'), 'email', 'pending') $$, 'it waits for M14');

-- JOB-04: giving up.
create function pg_temp.abandon(k text, p_revision integer, p_heartbeat text) returns boolean language sql as $$
  select public.abandon_contract(pg_temp.c(k), p_revision, p_heartbeat::timestamptz, '2040-01-03T15:07Z', '2040-01-06T15:07Z')
$$;
select is(pg_temp.abandon('f1', 1, '2040-01-03T14:30Z'), false, 'JOB-04: refused if the contract changed');
select is(pg_temp.abandon('f1', 2, '2040-01-02T12:00Z'), false, 'JOB-04: refused if a heartbeat came meanwhile');
select is(pg_temp.abandon('f1', 2, null), false, 'also if it was the first one');
select is((select count(*)::int from public.discipline_records where user_id = pg_temp.u('f1')), 0, 'and nothing was written');
savepoint warned;
update public.devices set last_sync_at = '2040-01-03T15:08Z' where id = '90000000-0000-0000-0000-0000000000f1';
select is(pg_temp.abandon('f1', 2, '2040-01-03T14:30Z'), false, 'JOB-04: refused if a browser reached the server in the last 72 hours');
rollback to savepoint warned;
update public.contracts set last_warning_sent_at = '2040-01-05T00:00Z' where id = pg_temp.c('f1');
select is(pg_temp.abandon('f1', 2, '2040-01-03T14:30Z'), false, 'EXIT-03: not if the last warning was given');
rollback to savepoint warned;
select is(pg_temp.abandon('f3', 0, '2040-01-02T12:00Z'), false, 'JOB-07: never a contract that ended another way');
select is(pg_temp.abandon('f1', 2, '2040-01-03T14:30Z'), true, 'JOB-04: given up');
select is(pg_temp.abandon('f1', 3, '2040-01-03T14:30Z'), false, 'JOB-07: once');
select results_eq($$ select c.status::text, c.last_warning_sent_at, r.kind::text, r.at, n.kind, n.status::text
    from public.contracts c join public.discipline_records r on r.user_id = c.user_id
    join public.notifications n on n.contract_id = c.id and n.kind = 'LAST_WARNING' where c.id = pg_temp.c('f1') $$,
  $$ values ('abandoned', '2040-01-06T15:07Z'::timestamptz, 'abandoned', '2040-01-06T15:07Z'::timestamptz, 'LAST_WARNING', 'pending') $$,
  'HB-02: status, record and one mail');
select is(pg_temp.abandon('f2', 0, null), true, 'HB-02: also without any heartbeat');

-- JOB-05: windows that nobody started. f2 is given up by now, so a contract of its own.
update public.contracts set status = 'active', revision = 9 where id = pg_temp.c('f2');
insert into public.tasks (id, contract_id, user_id, date, task_type, title, timebox_min, status, is_debt, debt_since) values
  ('40000000-0000-0000-0000-0000000000f1', pg_temp.c('f2'), pg_temp.u('f2'), '2040-01-05', 'lc_solve', 'today', 30, 'scheduled', false, null),
  ('40000000-0000-0000-0000-0000000000f2', pg_temp.c('f2'), pg_temp.u('f2'), '2040-01-03', 'lc_solve', 'debt', 30, 'scheduled', true, '2040-01-03'),
  ('40000000-0000-0000-0000-0000000000f3', pg_temp.c('f2'), pg_temp.u('f2'), '2040-01-05', 'lc_solve', 'done', 30, 'passed', false, null);
create function pg_temp.late(p_now text) returns setof jsonb language sql as $$
  select x from jsonb_array_elements(public.load_late(p_now::timestamptz, p_now::timestamptz - interval '30 minutes', 1000)) x where x ->> 'userId' = pg_temp.u('f2')::text
$$;
select is_empty($$ select pg_temp.late('2040-01-05T13:29Z') $$, 'JOB-05: not before 30 minutes');
select is((select x ->> 'contractId' from pg_temp.late('2040-01-05T13:30Z') x), pg_temp.c('f2')::text, 'with the id for the log');
select results_eq($$ select x -> 'day' ->> 'date', (select string_agg(t ->> 'status', ' ') from jsonb_array_elements(x -> 'tasks') t), jsonb_array_length(x -> 'sessions') from pg_temp.late('2040-01-05T13:30Z') x $$,
  $$ values ('2040-01-05', 'scheduled scheduled', 0) $$, 'JOB-05: the day with the work that is left');
select is_empty($$ select pg_temp.late('2040-01-05T14:00Z') $$, 'JOB-05: not after the window');
savepoint before;
update public.day_plans set planned_at = null where contract_id = pg_temp.c('f2') and settled_at is null;
select is_empty($$ select pg_temp.late('2040-01-05T13:30Z') $$, 'EXT-05: not without a plan');
rollback to savepoint before;
update public.day_plans set windows = jsonb_set(windows, '{0,tasks}', '0') where contract_id = pg_temp.c('f2') and settled_at is null;
select is_empty($$ select pg_temp.late('2040-01-05T13:30Z') $$, 'PLAN-12: not without tasks');
rollback to savepoint before;
-- What the jobs found. f3 has no active contract.
create function pg_temp.record() returns void language sql as $$
  select public.record_violations(jsonb_build_array(
    jsonb_build_object('userId', pg_temp.u('f2'), 'kind', 'late_start', 'date', '2040-01-05', 'windowId', '20000000-0000-0000-0000-0000000000f1'),
    jsonb_build_object('userId', pg_temp.u('f2'), 'kind', 'heartbeat_gap', 'gapStartedAt', '2040-01-05T12:00Z'),
    jsonb_build_object('userId', pg_temp.u('f3'), 'kind', 'heartbeat_gap', 'gapStartedAt', '2040-01-05T12:00Z')), '2040-01-05T13:32Z')
$$;
select pg_temp.record();
select pg_temp.record();
select results_eq($$ select user_id, kind::text, window_date, window_id::text, gap_started_at, at from public.violations
    where user_id in (pg_temp.u('f2'), pg_temp.u('f3')) order by 2 $$,
  $$ values (pg_temp.u('f2'), 'heartbeat_gap', null::date, null::text, '2040-01-05T12:00Z'::timestamptz, '2040-01-05T13:32Z'::timestamptz),
    (pg_temp.u('f2'), 'late_start', '2040-01-05', '20000000-0000-0000-0000-0000000000f1', null, '2040-01-05T13:32Z') $$,
  'JOB-03, JOB-05: stored once; JOB-07: not for an ended contract');
rollback to savepoint before;
insert into public.sessions (task_id, user_id, started_at, ended_at) values ('40000000-0000-0000-0000-0000000000f2', pg_temp.u('f2'), '2040-01-05T13:31Z', null);
select is((select jsonb_array_length(x -> 'sessions') from pg_temp.late('2040-01-05T13:35Z') x), 1, 'JOB-05: a start that came too late does not help');
update public.sessions set started_at = '2040-01-05T13:29Z' where user_id = pg_temp.u('f2');
select is_empty($$ select pg_temp.late('2040-01-05T13:35Z') $$, 'JOB-05: one in time does');
rollback to savepoint before;
insert into public.violations (user_id, kind, window_date, window_id, at) values (pg_temp.u('f2'), 'late_start', '2040-01-04', '20000000-0000-0000-0000-0000000000f1', '2040-01-04T13:30Z');
select is((select count(*)::int from pg_temp.late('2040-01-05T13:35Z')), 1, 'JOB-05: the same window of another day is another one');
insert into public.violations (user_id, kind, window_date, window_id, at) values (pg_temp.u('f2'), 'late_start', '2040-01-05', '20000000-0000-0000-0000-0000000000f1', '2040-01-05T13:30Z');
select is_empty($$ select pg_temp.late('2040-01-05T13:35Z') $$, 'JOB-05: once per window');
rollback to savepoint before;
update public.contracts set status = 'terminated' where id = pg_temp.c('f2');
select is_empty($$ select pg_temp.late('2040-01-05T13:30Z') $$, 'JOB-07: never for an ended contract');

-- Only the API may call these.
select is(has_function_privilege(r, f, 'execute'), r = 'service_role', r || ' ' || f)
  from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array[
    'public.load_due_changes(timestamptz, integer)', 'public.save_changes(uuid, integer, uuid[], timestamptz, jsonb)',
    'public.load_silent(timestamptz, timestamptz, timestamptz, integer, integer)', 'public.record_violations(jsonb, timestamptz)', 'public.enqueue_notification(uuid, text, text, jsonb)',
    'public.abandon_contract(uuid, integer, timestamptz, timestamptz, timestamptz)', 'public.load_late(timestamptz, timestamptz, integer)']) f;

select * from finish();
rollback;
