-- Task engine storage (M8): due days, settlement and planning writes, shared pools.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'one@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'two@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
    commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at) values
  ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', 'dev-leetcode', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist', 'active', '2039-12-30T03:00Z'),
  ('10000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c2', 'dev-leetcode', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist', 'terminated', '2039-12-30T03:00Z');
insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, windows, quota, quota_ref, plan_after)
  select c.id, c.user_id, '2040-01-02', 'Asia/Ho_Chi_Minh', '2040-01-01T17:00Z', '2040-01-02T17:00Z',
    '[{"id": "20000000-0000-0000-0000-0000000000c1", "start": "20:00", "end": "21:00", "startsAt": "2040-01-02T13:00:00.000Z", "endsAt": "2040-01-02T14:00:00.000Z", "tasks": 1}]',
    1, 1, '2040-01-01T17:10Z'
  from public.contracts c where c.id in ('10000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c2');

-- The local seed has other contracts, so every check is limited to ours.
create function pg_temp.due(p_now timestamptz, p_limit integer default 1000) returns setof text language sql as $$
  select d.contract_id::text || ' ' || d.kind
  from public.due_days(p_now, p_now + interval '10 minutes', p_now - interval '15 minutes', p_limit, p_limit, p_limit) d
  where d.contract_id::text like '10000000-%c_'
$$;
select is_empty($$ select pg_temp.due('2040-01-01T17:05Z') $$, 'PLAN-01: nothing is due before plan_after');
select results_eq($$ select pg_temp.due('2040-01-01T17:10Z') $$,
  $$ values ('10000000-0000-0000-0000-0000000000c1 plan') $$, 'due for planning; an ended contract never is');
select results_eq($$ select pg_temp.due('2040-01-02T12:50Z') $$,
  $$ values ('10000000-0000-0000-0000-0000000000c1 guard') $$, 'PLAN-11: close to the first window');
select results_eq($$ select pg_temp.due('2040-01-02T13:15Z') $$,
  $$ values ('10000000-0000-0000-0000-0000000000c1 guard') $$, 'PLAN-12: still in time');
select is_empty($$ select pg_temp.due('2040-01-02T13:16Z') $$, 'PLAN-12: no work is handed out once the last window is well under way');
savepoint day_off;
update public.day_plans set windows = '[]', quota = 0 where contract_id = '10000000-0000-0000-0000-0000000000c1';
select is_empty($$ select pg_temp.due('2040-01-01T17:09Z') $$, 'PLAN-06: a day off also waits for plan_after');
select results_eq($$ select pg_temp.due('2040-01-01T17:10Z') $$,
  $$ values ('10000000-0000-0000-0000-0000000000c1 guard') $$, 'PLAN-06: a day off needs no AI');
rollback to savepoint day_off;
select results_eq($$ select pg_temp.due('2040-01-02T17:00Z') $$,
  $$ values ('10000000-0000-0000-0000-0000000000c1 settle') $$, 'SETTLE-01: due when the day has ended');
select is_empty($$ select pg_temp.due('2040-01-02T17:00Z', 0) $$, 'the limits hold');

-- Claiming a day for the AI.
select is(public.claim_plan('10000000-0000-0000-0000-0000000000c1', '2040-01-02', '2040-01-01T17:09Z', '2040-01-01T17:19Z'), false, 'too early to claim');
select is(public.claim_plan('10000000-0000-0000-0000-0000000000c1', '2040-01-02', '2040-01-01T17:10Z', '2040-01-01T17:20Z'), true, 'the first run gets the day');
select is(public.claim_plan('10000000-0000-0000-0000-0000000000c1', '2040-01-02', '2040-01-01T17:10Z', '2040-01-01T17:20Z'), false, 'a second run does not');
select is(public.claim_plan('10000000-0000-0000-0000-0000000000c1', '2040-01-02', '2040-01-01T17:20Z', '2040-01-01T17:30Z'), true, 'a run that died frees the day later');

-- Saving a plan.
create function pg_temp.plan(p_quota integer) returns boolean language sql as $$
  select public.save_plan('10000000-0000-0000-0000-0000000000c1', '2040-01-02', p_quota, '2040-01-01T17:21Z',
    '{"quota": 2, "windows": [{"id": "20000000-0000-0000-0000-0000000000c1", "tasks": 2}]}', '[
    {"windowId": "20000000-0000-0000-0000-0000000000c1", "taskType": "lc_solve", "candidateId": "3sum", "title": "t", "why": "w",
     "instructions": ["a"], "timeboxMin": 35, "difficulty": "medium", "acceptance": ["b"], "verify": [{"type": "leetcode_ac"}],
     "allowedDomains": ["leetcode.com"], "model": "m", "promptVersion": "day-plan@1",
     "quiz": {"items": [{"question": "q", "options": ["1", "2", "3", "4"]}], "answers": [2]}},
    {"windowId": null, "taskType": "lc_review", "candidateId": "two-sum", "title": "t2", "why": "w",
     "instructions": ["a"], "timeboxMin": 25, "difficulty": null, "acceptance": ["b"], "verify": [{"type": "leetcode_ac"}],
     "allowedDomains": [], "model": null, "promptVersion": null, "quiz": null}]')
$$;
select is(pg_temp.plan(0), false, 'REST-05: refused when the quota changed meanwhile (sick day)');
select is(pg_temp.plan(1), true, 'a plan is stored once');
select is(pg_temp.plan(1), false, 'and not twice');
select results_eq(
  $$ select t.task_type, t.user_id::text, t.date::text, t.allowed_domains::text, t.created_at, t.model, q.version, q.answers::text
     from public.tasks t left join public.quizzes q on q.task_id = t.id
     where t.contract_id = '10000000-0000-0000-0000-0000000000c1' order by t.task_type desc $$,
  $$ values ('lc_solve', '00000000-0000-0000-0000-0000000000c1', '2040-01-02', '{leetcode.com}', '2040-01-01T17:21Z'::timestamptz, 'm', 1, '[2]'),
            ('lc_review', '00000000-0000-0000-0000-0000000000c1', '2040-01-02', '{}', '2040-01-01T17:21Z'::timestamptz, null::text, null::integer, null::text) $$,
  'tasks belong to the owner; the quiz has version 1 (ATT-03)');
select results_eq($$ select planned_at, quota, windows -> 0 ->> 'tasks' from public.day_plans where contract_id = '10000000-0000-0000-0000-0000000000c1' $$,
  $$ values ('2040-01-01T17:21Z'::timestamptz, 2, '2') $$, 'PLAN-12: the day is planned with the quota that was planned for');
select is((select revision from public.contracts where id = '10000000-0000-0000-0000-0000000000c1'), 1, 'a plan is a new revision');
select is(public.save_plan('10000000-0000-0000-0000-0000000000c2', '2040-01-02', 1, now(), '{"quota": 0, "windows": []}', '[]'), false, 'EXIT-01: never for an ended contract');

-- Loading and saving a settlement.
insert into public.submissions (task_id, user_id, attempt_no, submitted_at)
  select id, user_id, 1, '2040-01-02T13:30Z' from public.tasks where contract_id = '10000000-0000-0000-0000-0000000000c1' and task_type = 'lc_solve';
insert into public.sessions (task_id, user_id, started_at)
  select id, user_id, '2040-01-02T13:00Z' from public.tasks where contract_id = '10000000-0000-0000-0000-0000000000c1' and task_type = 'lc_solve';
insert into public.appeals (user_id, submission_id, requested_at)
  select user_id, id, '2040-01-02T13:40Z' from public.submissions where user_id = '00000000-0000-0000-0000-0000000000c1';
insert into public.unlocks (user_id, status, requested_at, eligible_at, granted_at, expires_at) values
  ('00000000-0000-0000-0000-0000000000c1', 'expired', '2040-01-02T10:00Z', '2040-01-02T10:10Z', '2040-01-02T10:10Z', '2040-01-02T10:40Z'),
  ('00000000-0000-0000-0000-0000000000c1', 'expired', '2039-12-31T10:00Z', '2039-12-31T10:10Z', '2039-12-31T10:10Z', '2039-12-31T10:40Z');
-- One change under an earlier contract, one under this one.
insert into public.timezone_changes (user_id, from_tz, to_tz, requested_at, effective_at) values
  ('00000000-0000-0000-0000-0000000000c1', 'Asia/Ho_Chi_Minh', 'Asia/Tokyo', '2039-06-01T00:00Z', '2039-06-01T17:00Z'),
  ('00000000-0000-0000-0000-0000000000c1', 'America/New_York', 'Asia/Seoul', '2039-12-31T00:00Z', '2039-12-31T17:00Z');
create temp table loaded as select public.load_settlement('10000000-0000-0000-0000-0000000000c1') as s;
select is((select s ->> 'revision' from loaded), '1', 'loads the revision');
select is((select s -> 'day' ->> 'date' from loaded), '2040-01-02', 'loads the open day');
select is((select jsonb_array_length(s -> 'tasks') from loaded), 2, 'loads the tasks of the day');
select is((select count(*)::integer from loaded, jsonb_array_elements(s -> 'tasks') t, jsonb_array_elements(t -> 'submissions')), 1, 'with their submissions');
select is((select jsonb_array_length(s -> 'sessions') from loaded), 1, 'loads open sessions');
select is((select s -> 'appeals' -> 0 ->> 'attemptNo' from loaded), '1', 'APL-05: loads open appeals by task and attempt');
select is((select jsonb_array_length(s -> 'unlocks') from loaded), 1, 'loads the unlocks of the day only');
select is((select s -> 'timezoneChanges' -> 0 ->> 'fromTz' || jsonb_array_length(s -> 'timezoneChanges') from loaded), 'America/New_York1', 'TZ-01: only the zone changes since signing count');
select is(public.load_settlement('10000000-0000-0000-0000-0000000000c2'), null, 'EXIT-01: an ended contract has nothing to settle');

create function pg_temp.settle(p_revision integer, p_task uuid, p_date text default '2040-01-02') returns boolean language sql as $$
  select public.save_settlement('10000000-0000-0000-0000-0000000000c1', p_revision, jsonb_build_object(
    'day', jsonb_build_object('date', p_date, 'settledAt', '2040-01-02T17:01:00Z', 'quota', 1, 'quotaMet', false, 'streakAfter', 0),
    'streak', '{"current": 0, "best": 4}'::jsonb,
    'tasks', jsonb_build_array(jsonb_build_object('id', p_task, 'status', 'cancelled', 'isDebt', true, 'debtSince', '2040-01-02', 'cancelReason', 'bankrupt')),
    'sessions', (select jsonb_agg(jsonb_build_object('id', x.id, 'endedAt', '2040-01-02T17:00:00Z')) from public.sessions x where x.user_id = '00000000-0000-0000-0000-0000000000c1'),
    'ledger', jsonb_build_array(jsonb_build_object('taskId', p_task, 'delta', 1, 'reason', 'unfinished', 'at', '2040-01-02T17:00:00Z')),
    'lockdowns', '[{"kind": "bankrupt", "startsAt": "2040-01-02T17:00:00Z", "endsAt": "2040-01-04T17:00:00Z"}]'::jsonb,
    'discipline', '[{"kind": "bankruptcy", "at": "2040-01-02T17:00:00Z"}]'::jsonb,
    'next', '{"date": "2040-01-03", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2040-01-02T17:00:00Z", "endsAt": "2040-01-03T17:00:00Z", "windows": [], "quota": 0, "quotaRef": 1, "planAfter": "2040-01-02T17:05:00Z"}'::jsonb))
$$;
create temp table solve as select id from public.tasks where contract_id = '10000000-0000-0000-0000-0000000000c1' and task_type = 'lc_solve';
select is(pg_temp.settle(0, (select id from solve)), false, 'an old revision is refused');
select is((select settled_at from public.day_plans where contract_id = '10000000-0000-0000-0000-0000000000c1'), null, 'and nothing was written');
select throws_ok($$ select pg_temp.settle(1, gen_random_uuid()) $$, null, null, 'a task that is not of this contract aborts everything');
select is(pg_temp.settle(1, (select id from solve)), true, 'SETTLE-09: a settlement is stored once');
select is(pg_temp.settle(1, (select id from solve)), false, 'and not twice with the same revision');
select is(pg_temp.settle(2, (select id from solve)), false, 'nor with the new one: the day is settled');
select results_eq(
  $$ select status::text, is_debt, debt_since::text, cancel_reason::text from public.tasks where id = (select id from solve) $$,
  $$ values ('cancelled', true, '2040-01-02', 'bankrupt') $$, 'the task is changed');
select results_eq(
  $$ select current_streak, best_streak, revision from public.contracts where id = '10000000-0000-0000-0000-0000000000c1' $$,
  $$ values (0, 4, 2) $$, 'streak and revision');
select is((select ended_at from public.sessions where task_id = (select id from solve)), '2040-01-02T17:00Z'::timestamptz, 'the session ends');
select results_eq(
  $$ select (select count(*) from public.debt_ledger where user_id = u), (select count(*) from public.lockdowns where user_id = u),
       (select count(*) from public.discipline_records where user_id = u), (select count(*) from public.day_plans where user_id = u and settled_at is null)
     from (values ('00000000-0000-0000-0000-0000000000c1'::uuid)) v(u) $$,
  $$ values (1::bigint, 1::bigint, 1::bigint, 1::bigint) $$, 'one row each, and one open day');
select is((select quota_met from public.day_plans where contract_id = '10000000-0000-0000-0000-0000000000c1' and date = '2040-01-02'), false, 'the result of the day');

-- A task that became an open debt is loaded with the next day.
insert into public.tasks (contract_id, user_id, date, task_type, title, timebox_min, is_debt, debt_since)
  values ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', '2039-12-30', 'lc_solve', 'old', 30, true, '2039-12-30');
select is((select jsonb_array_length(public.load_settlement('10000000-0000-0000-0000-0000000000c1') -> 'tasks')), 1, 'DEBT-02: open debts of earlier days count, closed ones do not');

-- What the planner reads.
insert into public.roadmap_weeks (contract_id, user_id, week_index, objectives)
  values ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c1', 0, '{"title": "a", "items": [], "chapterIds": []}');
create temp table planning as select public.load_planning('10000000-0000-0000-0000-0000000000c1') as p;
select is((select p -> 'day' ->> 'date' from planning), '2040-01-03', 'loads the day to plan');
select is((select jsonb_array_length(p -> 'history') from planning), 3, 'loads every task given so far');
select is((select jsonb_array_length(p -> 'roadmap') from planning), 1, 'loads the roadmap');
select is((select p::text like '%answers%' from planning), false, 'CLAUDE.md rule 6: no quiz answers in the planning data');
select is(public.load_planning('10000000-0000-0000-0000-0000000000c2'), null, 'EXIT-01: nothing to plan for an ended contract');

-- Nobody but the API.
insert into public.pool_candidates (source, id, title) values ('hf_models', 'a/b', 'a/b');
select throws_ok($$ insert into public.pool_candidates (source, id, title) values ('user_materials', 'x', 'x') $$, '23514', null, 'the shared pool never holds private material');
select is((select relrowsecurity from pg_class where oid = 'public.pool_candidates'::regclass), true, 'RLS is on');
set local role authenticated;
select throws_ok($$ select * from public.pool_candidates $$, '42501', null, 'clients cannot read the pool');
select throws_ok($$ select public.load_settlement('10000000-0000-0000-0000-0000000000c1') $$, '42501', null, 'load_settlement is closed');
select throws_ok($$ select public.load_planning('10000000-0000-0000-0000-0000000000c1') $$, '42501', null, 'load_planning is closed');
select throws_ok($$ select public.save_settlement('10000000-0000-0000-0000-0000000000c1', 2, '{}') $$, '42501', null, 'save_settlement is closed');
select throws_ok($$ select public.save_plan('10000000-0000-0000-0000-0000000000c1', '2040-01-03', 0, now(), '{}', '[]') $$, '42501', null, 'save_plan is closed');
select throws_ok($$ select public.claim_plan('10000000-0000-0000-0000-0000000000c1', '2040-01-03', now(), now()) $$, '42501', null, 'claim_plan is closed');
select throws_ok($$ select * from public.due_days(now(), now(), now(), 1, 1, 1) $$, '42501', null, 'due_days is closed');
reset role;

select * from finish();
rollback;
