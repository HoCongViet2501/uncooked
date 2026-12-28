-- The weekly report (M14b, REP-01 to REP-08). Sundays: 2040-01-01, 2040-01-08.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- r1: signed long ago. r2: signed on the Thursday of the week, after an earlier contract (r4) ended. r3: ended.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || n)::uuid, n || '@report.local' from unnest(array['a1', 'a2', 'a3']) n;
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline, commitment_sentence, tasks_per_hour,
    budget_min, block_mode, status, signed_at)
  select ('10000000-0000-0000-0000-0000000000' || k)::uuid, ('00000000-0000-0000-0000-0000000000' || u)::uuid,
    'dev-leetcode', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist', s::public.contract_status, at::timestamptz
  from (values ('a1', 'a1', 'active', '2039-12-20T03:00Z'), ('a2', 'a2', 'active', '2040-01-04T03:00Z'),
    ('a3', 'a3', 'terminated', '2039-12-20T03:00Z'), ('a4', 'a2', 'abandoned', '2039-12-20T03:00Z')) x(k, u, s, at);
create function pg_temp.c(n text) returns uuid language sql as $$ select ('10000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.u(n text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || n)::uuid $$;
-- Two hours every evening, half of them with tasks.
insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, windows, quota, quota_ref, planned_at, settled_at)
  select c.id, c.user_id, d::date, 'Asia/Ho_Chi_Minh', d - interval '7 hours', d + interval '17 hours',
    '[{"id": "w1", "start": "20:00", "end": "21:00", "tasks": 1}, {"id": "w2", "start": "21:00", "end": "22:00", "tasks": 0}]',
    1, 1, d - interval '6 hours', case when d <= '2040-01-08Z' then d + interval '17 hours 2 minutes' end
  from public.contracts c, generate_series('2039-12-21Z'::timestamptz, '2040-01-09Z', '1 day') d
  where c.id::text like '10000000-%a_' and d >= date_trunc('day', c.signed_at) + interval '1 day' and (c.id <> pg_temp.c('a4') or d < '2040-01-04Z');
insert into public.tasks (contract_id, user_id, date, task_type, title, timebox_min, status, is_debt, debt_since, passed_at)
  select pg_temp.c(k), pg_temp.u(u), d::date, 'lc_solve', 't', m, (case s when 'given' then 'scheduled' else s end)::public.task_status, s = 'scheduled', case when s = 'scheduled' then d::date end,
    case when s = 'passed' then d::date + interval '13 hours' end
  from (values ('a1', 'a1', '2039-12-31', 30, 'passed'), ('a1', 'a1', '2040-01-02', 30, 'passed'), ('a1', 'a1', '2040-01-08', 45, 'passed'),
    ('a1', 'a1', '2040-01-03', 30, 'scheduled'), ('a1', 'a1', '2040-01-09', 30, 'given'), ('a2', 'a2', '2040-01-06', 20, 'passed'), ('a4', 'a2', '2040-01-03', 60, 'scheduled')) x(k, u, d, m, s);
insert into public.violations (user_id, kind, gap_started_at, at) values
  (pg_temp.u('a1'), 'heartbeat_gap', '2040-01-01T16:59Z', '2040-01-01T16:59Z'), (pg_temp.u('a1'), 'heartbeat_gap', '2040-01-01T17:00Z', '2040-01-01T17:00Z'),
  (pg_temp.u('a1'), 'heartbeat_gap', '2040-01-08T16:59Z', '2040-01-08T16:59Z'), (pg_temp.u('a1'), 'heartbeat_gap', '2040-01-08T17:00Z', '2040-01-08T17:00Z'),
  (pg_temp.u('a2'), 'heartbeat_gap', '2040-01-03T13:00Z', '2040-01-03T13:00Z'), (pg_temp.u('a2'), 'heartbeat_gap', '2040-01-06T13:00Z', '2040-01-06T13:00Z');
insert into public.usage_daily (user_id, date, budget_used_min) values
  (pg_temp.u('a1'), '2040-01-01', 100), (pg_temp.u('a1'), '2040-01-02', 30), (pg_temp.u('a1'), '2040-01-08', 12), (pg_temp.u('a1'), '2040-01-09', 100),
  (pg_temp.u('a2'), '2040-01-03', 50), (pg_temp.u('a2'), '2040-01-05', 7);
insert into public.assessments (contract_id, user_id, kind, items, result, estimate)
  values (pg_temp.c('a1'), pg_temp.u('a1'), 'placement', '[]', '{}', '{"minHours": 10, "maxHours": 20, "why": "w", "model": null, "promptVersion": null}');

create function pg_temp.week(p_now text, p_limit integer default 1000) returns table (k text, x jsonb) language sql as $$
  select right(x ->> 'contractId', 2), x from jsonb_array_elements(public.load_week_ends(p_now::timestamptz, p_limit)) x
  where x ->> 'contractId' like '10000000-%a_' order by 1 $$;
select results_eq($$ select k, x ->> 'sunday' from pg_temp.week('2040-01-08T16:59Z') $$, $$ values ('a1', '2040-01-01') $$, 'REP-01: not before Sunday is over');
select results_eq($$ select k, x ->> 'sunday', x ->> 'firstDay', (x ->> 'debts')::int, (x ->> 'violations')::int, (x ->> 'leisureMin')::int, x -> 'timeboxes', x -> 'estimate' ->> 'maxHours'
    from pg_temp.week('2040-01-08T17:07Z') $$,
  $$ values ('a1', '2040-01-08', '2039-12-21', 1, 2, 42, '{"count": 5, "minutes": 165}'::jsonb, '20'), ('a2', '2040-01-08', '2040-01-05', 0, 1, 7, '{"count": 1, "minutes": 20}', null) $$,
  'REP-02, REP-03: the facts of the week, of this contract only; REP-07: none for one that ended');
select results_eq($$ select w ->> 'date', (w ->> 'hours')::numeric, (w ->> 'quota')::int, (w ->> 'passed')::int from pg_temp.week('2040-01-08T17:07Z') q, jsonb_array_elements(q.x -> 'worked') w where k = 'a1' and w ->> 'date' >= '2040-01-07' $$,
  $$ values ('2040-01-07', 1::numeric, 1, 0), ('2040-01-08', 1, 1, 1) $$, 'REP-04: hours of windows with tasks, by day');
select is((select x ->> 'deadline' from pg_temp.week('2040-01-08T17:07Z') where k = 'a1'), '2040-03-31', 'REP-05: with the terms, to know the deadline in force');
savepoint days;
update public.day_plans set planned_at = null where contract_id = pg_temp.c('a1') and date = '2040-01-07';
update public.day_plans set settled_at = ends_at where contract_id = pg_temp.c('a1') and date = '2040-01-09';
select is((select jsonb_path_query_array(x -> 'worked', '$[*].date') - (array(select generate_series('2039-12-21Z'::timestamptz, '2040-01-05Z', '1 day')::date::text)) from pg_temp.week('2040-01-08T17:07Z') where k = 'a1'),
  '["2040-01-06", "2040-01-08"]', 'REP-02, REP-04: days that had a plan, up to that Sunday');
rollback to savepoint days;

savepoint submitted;
update public.tasks set status = 'submitted' where contract_id = pg_temp.c('a1') and status = 'scheduled';
select is((select (x ->> 'debts')::int from pg_temp.week('2040-01-08T17:07Z') where k = 'a1'), 1, 'REP-02: a debt that waits for its grade is owed');
rollback to savepoint submitted;

-- The debt of the 3rd fails twice: the task that replaced its replacement is done on the 5th.
savepoint replaced;
update public.tasks set status = 'failed' where contract_id = pg_temp.c('a1') and date = '2040-01-03';
insert into public.tasks (id, contract_id, user_id, date, task_type, title, timebox_min, status, is_debt, debt_since, origin_task_id, passed_at)
  select '40000000-0000-0000-0000-0000000000f1'::uuid, contract_id, user_id, '2040-01-04', 'lc_solve', 't', 30, 'failed', true, '2040-01-03', id, null::timestamptz
    from public.tasks where contract_id = pg_temp.c('a1') and date = '2040-01-03';
insert into public.tasks (contract_id, user_id, date, task_type, title, timebox_min, status, is_debt, debt_since, origin_task_id, passed_at)
  values (pg_temp.c('a1'), pg_temp.u('a1'), '2040-01-05', 'lc_solve', 't', 30, 'passed', true, '2040-01-03', '40000000-0000-0000-0000-0000000000f1', '2040-01-05T13:00Z');
select results_eq($$ select w ->> 'date' from pg_temp.week('2040-01-08T17:07Z') q, jsonb_array_elements(q.x -> 'worked') w where k = 'a1' and (w ->> 'passed')::int = 1 and w ->> 'date' >= '2040-01-02' $$,
  $$ values ('2040-01-02'), ('2040-01-03'), ('2040-01-08') $$, 'REP-02: a replacement counts for the day of the first task');
insert into public.contract_changes (contract_id, user_id, change_group, kind, ops, requested_at, effective_at)
  values (pg_temp.c('a1'), pg_temp.u('a1'), 'schedule', 'relax', '[]', '2040-01-01Z', '2040-01-04Z');
select is((select x -> 'worked' from jsonb_array_elements(public.load_due_changes('2040-01-08T17:07Z', 1000)) x where x ->> 'contractId' = pg_temp.c('a1')::text),
  (select x -> 'worked' from pg_temp.week('2040-01-08T17:07Z') where k = 'a1'), 'JOB-02: the check of a changed schedule counts the same hours');
rollback to savepoint replaced;

savepoint late;
update public.day_plans set settled_at = null where contract_id = pg_temp.c('a1') and date = '2040-01-08';
select is((select x ->> 'sunday' from pg_temp.week('2040-01-08T17:07Z') where k = 'a1'), null, 'REP-01: a Sunday that is not settled waits, and the one before is too old');
-- The clocks went forward, so the week before ended less than 7 days ago.
update public.day_plans set ends_at = ends_at + interval '1 hour' where contract_id = pg_temp.c('a1') and date = '2040-01-01';
select is((select x ->> 'sunday' from pg_temp.week('2040-01-08T17:07Z') where k = 'a1'), null, 'REP-01: nor does it bring up the week before');
rollback to savepoint late;
select is_empty($$ select * from pg_temp.week('2040-01-15T17:00Z') $$, 'REP-01: a week later it is not made up for');
select is((select count(*)::int from pg_temp.week('2040-01-08T17:07Z', 0)), 0, 'the limit holds');

create function pg_temp.save(p_passed integer) returns integer language sql as $$
  select public.save_reports(jsonb_build_array(
    jsonb_build_object('contractId', pg_temp.c('a1'), 'weekStart', '2040-01-02', 'stats', jsonb_build_object('passed', p_passed), 'forecast', '{"date": null}'::jsonb),
    jsonb_build_object('contractId', pg_temp.c('a2'), 'weekStart', '2040-01-02', 'stats', '{}'::jsonb, 'forecast', null),
    jsonb_build_object('contractId', pg_temp.c('a3'), 'weekStart', '2040-01-02', 'stats', '{}'::jsonb, 'forecast', null))) $$;
select is(pg_temp.save(2), 2, 'REP-07: stored, but not for a contract that ended');
select is(pg_temp.save(5), 0, 'REP-07: a second run changes nothing');
select results_eq($$ select user_id, week_start, stats ->> 'passed', forecast is null from public.weekly_reports where user_id::text like '00000000-%a_' order by 1 $$,
  $$ values (pg_temp.u('a1'), '2040-01-02'::date, '2', false), (pg_temp.u('a2'), '2040-01-02', null, true) $$, 'REP-07: as the first run stored it');
select is_empty($$ select * from pg_temp.week('2040-01-08T18:07Z') $$, 'REP-07: and there is nothing left to do');

select is(has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute'), false, f || ' is not for clients')
  from unnest(array['public.load_week_ends(timestamptz, integer)', 'public.save_reports(jsonb)', 'public.worked_days(uuid, date)']) f;

select * from finish();
rollback;
