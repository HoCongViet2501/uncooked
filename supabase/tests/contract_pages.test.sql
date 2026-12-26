-- The contract pages (M13b, TERM-01 to TERM-10).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- a1: active. a2: ended. a3: the active contract of someone else.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000000' || n)::uuid, n || '@terms.local' from unnest(array['a1', 'a2', 'a3']) n;
create function pg_temp.u(n text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.c(n text) returns uuid language sql as $$ select ('10000000-0000-0000-0000-0000000000' || n)::uuid $$;
update public.profiles set timezone = 'Asia/Ho_Chi_Minh' where id in (pg_temp.u('a1'), pg_temp.u('a2'), pg_temp.u('a3'));
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
    commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
  select pg_temp.c(n), pg_temp.u(n), 'dev-leetcode', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist',
    (case n when 'a2' then 'terminated' else 'active' end)::public.contract_status, '2039-12-30T03:00Z'
  from unnest(array['a1', 'a2', 'a3']) n;
insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, windows, quota, quota_ref, planned_at, settled_at)
  select c.id, c.user_id, d::date, 'Asia/Ho_Chi_Minh', d - interval '7 hours', d + interval '17 hours',
    jsonb_build_array(jsonb_build_object('id', '20000000-0000-0000-0000-0000000000a1', 'start', '20:00', 'end', '21:00',
      'startsAt', d + interval '13 hours', 'endsAt', d + interval '14 hours', 'tasks', 1)),
    1, 1, d - interval '6 hours', case when d < '2040-01-05Z' then d + interval '18 hours' end
  from public.contracts c, generate_series('2040-01-02Z'::timestamptz, '2040-01-05Z', '1 day') d
  where c.id in (pg_temp.c('a1'), pg_temp.c('a3'));
insert into public.tasks (id, contract_id, user_id, date, task_type, title, timebox_min, status, passed_at) values
  ('40000000-0000-0000-0000-0000000000a1', pg_temp.c('a1'), pg_temp.u('a1'), '2040-01-05', 'lc_solve', 'today', 30, 'active', null),
  ('40000000-0000-0000-0000-0000000000a2', pg_temp.c('a1'), pg_temp.u('a1'), '2040-01-03', 'lc_solve', 'done', 30, 'passed', '2040-01-03T13:30Z');
insert into public.sessions (id, task_id, user_id, started_at) values
  ('50000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-0000000000a1', pg_temp.u('a1'), '2040-01-05T07:00Z');
insert into public.protected_blocks (contract_id, user_id, weekday, start_time, end_time, label) values
  (pg_temp.c('a1'), pg_temp.u('a1'), 1, '08:00', '17:00', 'work'), (pg_temp.c('a3'), pg_temp.u('a3'), 2, '08:00', '09:00', null);
insert into public.assessments (contract_id, user_id, kind, items, result, estimate)
  values (pg_temp.c('a1'), pg_temp.u('a1'), 'placement', '[]', '{}', '{"minHours": 10, "maxHours": 20, "why": "w", "model": null, "promptVersion": null}');
insert into public.materials (user_id, contract_id, storage_path, title, domains) values
  (pg_temp.u('a1'), pg_temp.c('a1'), pg_temp.u('a1') || '/a', 'a', '{a.org,b.org}'), (pg_temp.u('a1'), pg_temp.c('a1'), pg_temp.u('a1') || '/b', 'b', '{b.org}');
insert into public.rest_days (id, contract_id, user_id, date, kind, status, requested_at) values
  ('60000000-0000-0000-0000-0000000000a1', pg_temp.c('a1'), pg_temp.u('a1'), '2040-01-01', 'sick', 'approved', '2040-01-01T03:00Z'),
  ('60000000-0000-0000-0000-0000000000a2', pg_temp.c('a1'), pg_temp.u('a1'), '2040-01-20', 'planned', 'approved', '2040-01-02T03:00Z'),
  ('60000000-0000-0000-0000-0000000000a3', pg_temp.c('a1'), pg_temp.u('a1'), '2040-01-21', 'planned', 'cancelled', '2040-01-02T03:00Z'),
  ('60000000-0000-0000-0000-0000000000a4', pg_temp.c('a3'), pg_temp.u('a3'), '2040-01-20', 'planned', 'approved', '2040-01-02T03:00Z');
insert into public.lockdowns (user_id, kind, starts_at, ends_at) values
  (pg_temp.u('a1'), 'bankrupt', '2040-01-01T00:00Z', '2040-01-03T00:00Z'), (pg_temp.u('a1'), 'bankrupt', '2040-01-04T00:00Z', '2040-01-06T00:00Z');
insert into public.contract_changes (id, contract_id, user_id, ops, change_group, kind, requested_at, effective_at, applied_at) values
  ('30000000-0000-0000-0000-0000000000a1', pg_temp.c('a1'), pg_temp.u('a1'), '[]', 'blocking', 'relax', '2040-01-04T00:00Z', '2040-01-07T00:00Z', null),
  ('30000000-0000-0000-0000-0000000000a2', pg_temp.c('a1'), pg_temp.u('a1'), '[]', 'blocking', 'tighten', '2040-01-04T00:00Z', '2040-01-04T00:00Z', '2040-01-04T00:00Z'),
  ('30000000-0000-0000-0000-0000000000a3', pg_temp.c('a3'), pg_temp.u('a3'), '[]', 'blocking', 'relax', '2040-01-04T00:00Z', '2040-01-07T00:00Z', null);

create function pg_temp.load(n text) returns jsonb language sql as $$ select public.load_terms(pg_temp.u(n), '2040-01-05T08:00Z') $$;
create function pg_temp.dates(p jsonb) returns text language sql as $$ select string_agg(right(x ->> 'date', 5), ' ' order by x ->> 'date') from jsonb_array_elements(p) x $$;

-- TERM-01: loading.
select is(pg_temp.load('a2'), null, 'TERM-01: nothing without an active contract');
select is(pg_temp.load('a1') -> 'protectedBlocks', '[{"weekday": 1, "start": "08:00", "end": "17:00", "label": "work"}]'::jsonb, 'TERM-01: the protected hours of this contract');
select is(pg_temp.dates(pg_temp.load('a1') -> 'restDays'), '01-01 01-20', 'REST-06: approved days, also those that are over');
select is((select string_agg(x ->> 'kind' || left(x ->> 'endsAt', 10), ' ') from jsonb_array_elements(pg_temp.load('a1') -> 'lockdowns') x), 'bankrupt2040-01-06', 'only the lockdown that runs');
select is(pg_temp.dates(pg_temp.load('a1') -> 'days'), '01-03 01-04 01-05', 'the days around now');
select is(pg_temp.load('a1') -> 'studyDomains', '["a.org", "b.org"]'::jsonb, 'ONB-15: sites of the materials, each once');
select is((select count(*)::int from jsonb_array_elements(pg_temp.load('a1') -> 'worked') w where w ->> 'passed' = '1'), 1, 'JOB-02: what was worked');
select is(jsonb_array_length(pg_temp.load('a1') -> 'worked'), 3, 'JOB-02: on settled days only');
select is(pg_temp.load('a1') -> 'estimate' ->> 'maxHours', '20', 'JOB-02: with the estimate');
select is(pg_temp.load('a3') -> 'studyDomains', '[]'::jsonb, 'TERM-01: nothing of anybody else');
select is(pg_temp.dates(public.load_work(pg_temp.u('a1')) -> 'restDays'), '01-01 01-20 01-21', 'REST-06: the work knows the sick days of the whole month');
select is(public.load_locks(pg_temp.u('a1'), null, '2040-01-01T00:00Z') ->> 'tz', 'Asia/Ho_Chi_Minh', 'EMG-11: a contract whose days are all ahead shows the zone of the profile');

-- TERM-09: every write goes by the revision and stays within its contract.
create function pg_temp.save(n text, p_revision integer, p_patch jsonb) returns boolean language sql as $$ select public.save_terms(pg_temp.c(n), p_revision, p_patch) $$;
create function pg_temp.revision(n text) returns integer language sql as $$ select revision from public.contracts where id = pg_temp.c(n) $$;
select is(pg_temp.save('a1', 4, '{"protectedBlocks": []}'), false, 'TERM-09: another revision is refused');
select is(pg_temp.save('a2', 0, '{"protectedBlocks": []}'), false, 'and so is an ended contract');
select is((select count(*)::int from public.protected_blocks where contract_id = pg_temp.c('a1')), 1, 'and nothing was written');
select is(pg_temp.save('a1', 0, '{"changes": [
    {"group": "schedule", "kind": "tighten", "ops": [{"op": "set", "field": "tasksPerHour", "value": 2}], "requestedAt": "2040-01-05T08:00Z", "effectiveAt": "2040-01-05T17:00Z", "appliedAt": null},
    {"group": "blocking", "kind": "tighten", "ops": [], "requestedAt": "2040-01-05T08:00Z", "effectiveAt": "2040-01-05T08:00Z", "appliedAt": "2040-01-05T08:00Z"}]}'), true, 'CHG-03: changes are stored');
select results_eq($$ select change_group::text, kind::text, ops, effective_at, applied_at, user_id from public.contract_changes where requested_at = '2040-01-05T08:00Z' order by 1 $$,
  $$ values ('blocking', 'tighten', '[]'::jsonb, '2040-01-05T08:00Z'::timestamptz, '2040-01-05T08:00Z'::timestamptz, pg_temp.u('a1')),
    ('schedule', 'tighten', '[{"op": "set", "field": "tasksPerHour", "value": 2}]', '2040-01-05T17:00Z', null, pg_temp.u('a1')) $$, 'CHG-03: each with its own time');
select is(pg_temp.revision('a1'), 1, 'TERM-09: and it is a new revision');

select is(pg_temp.save('a1', 1, '{"cancelChange": {"id": "30000000-0000-0000-0000-0000000000a1", "at": "2040-01-05T09:00Z"}}'), true, 'CHG-04: cancelled');
select is((select cancelled_at from public.contract_changes where id = '30000000-0000-0000-0000-0000000000a1'), '2040-01-05T09:00Z', 'CHG-04: at that time');
select throws_like($$ select pg_temp.save('a1', 2, '{"cancelChange": {"id": "30000000-0000-0000-0000-0000000000a1", "at": "2040-01-05T09:30Z"}}') $$, '%no such change%', 'CHG-04: once');
select throws_like($$ select pg_temp.save('a1', 2, '{"cancelChange": {"id": "30000000-0000-0000-0000-0000000000a2", "at": "2040-01-05T09:30Z"}}') $$, '%no such change%', 'CHG-04: not one that was applied');
select throws_like($$ select pg_temp.save('a1', 2, '{"cancelChange": {"id": "30000000-0000-0000-0000-0000000000a3", "at": "2040-01-05T09:30Z"}}') $$, '%no such change%', 'TERM-09: not one of another contract');
select is(pg_temp.revision('a1'), 2, 'all or nothing');

select is(pg_temp.save('a1', 2, '{"protectedBlocks": [{"weekday": 3, "start": "23:00", "end": "24:00", "label": null}, {"weekday": 4, "start": "00:00", "end": "06:00", "label": "sleep"}]}'), true, 'CHG-09: protected hours');
select results_eq($$ select weekday::int, start_time::text, end_time::text, label from public.protected_blocks where contract_id = pg_temp.c('a1') order by 1 $$,
  $$ values (3, '23:00', '24:00', null::text), (4, '00:00', '06:00', 'sleep') $$, 'CHG-09: take the place of the old ones');
select is((select count(*)::int from public.protected_blocks where contract_id = pg_temp.c('a3')), 1, 'those of others stay');

select is(pg_temp.save('a1', 3, '{"restDays": [{"date": "2040-01-25", "kind": "planned", "requestedAt": "2040-01-05T08:00Z"}]}'), true, 'REST-01: a rest day');
select is(pg_temp.save('a1', 4, '{"cancelRestDay": "60000000-0000-0000-0000-0000000000a2"}'), true, 'REST-08: another one is taken back');
select is(pg_temp.dates(pg_temp.load('a1') -> 'restDays'), '01-01 01-25', 'REST-08: and free again');
select is((select count(*)::int from public.rest_days where id = '60000000-0000-0000-0000-0000000000a2'), 0, 'REST-11: a cancelled day is not kept');
select throws_like($$ select pg_temp.save('a1', 5, '{"cancelRestDay": "60000000-0000-0000-0000-0000000000a4"}') $$, '%no such rest day%', 'TERM-09: never one of another contract');

select is(pg_temp.save('a1', 5, '{"lockdowns": [{"kind": "voluntary", "startsAt": "2040-01-05T08:00Z", "endsAt": "2040-01-05T11:00Z"}]}'), true, 'LOCK-02: a lockdown');
select is((select count(*)::int from public.lockdowns where user_id = pg_temp.u('a1') and kind = 'voluntary' and ends_at = '2040-01-05T11:00Z'), 1, 'LOCK-02: until then');

select is(pg_temp.save('a1', 6, '{"timezone": {"fromTz": "Asia/Ho_Chi_Minh", "toTz": "Asia/Tokyo", "requestedAt": "2040-01-05T08:00Z", "effectiveAt": "2040-01-05T17:00Z"}}'), true, 'TZ-01: a new time zone');
select results_eq($$ select p.timezone, pg_temp.load('a1') -> 'timezoneChanges' -> 0 ->> 'fromTz' from public.profiles p where p.id = pg_temp.u('a1') $$,
  $$ values ('Asia/Tokyo', 'Asia/Ho_Chi_Minh') $$, 'TERM-10: the profile has it at once, the change knows the old one');
select is((select timezone from public.profiles where id = pg_temp.u('a3')), 'Asia/Ho_Chi_Minh', 'and nobody else');
update public.day_plans set starts_at = '2020-01-04T17:00Z' where contract_id = pg_temp.c('a1') and date = '2040-01-05';
select is(public.load_locks(pg_temp.u('a1'), null, '2040-01-01T00:00Z') ->> 'tz', 'Asia/Ho_Chi_Minh', 'EMG-11: the unlock page goes by the day, not by the profile');

-- TERM-08: a sick day, all or nothing.
create function pg_temp.sick(p_revision integer, p_date text) returns boolean language sql as $$
  select pg_temp.save('a1', p_revision, jsonb_build_object(
    'sick', jsonb_build_object(
      'work', '{"tasks": [{"id": "40000000-0000-0000-0000-0000000000a1", "status": "cancelled", "isDebt": false, "debtSince": null, "cancelReason": "sick", "attempts": 0, "quizVersion": 0, "passedAt": null, "startedAt": "2040-01-05T07:00Z", "sessionCode": null}],
        "newTasks": [], "sessions": [{"id": "50000000-0000-0000-0000-0000000000a1", "taskId": "40000000-0000-0000-0000-0000000000a1", "startedAt": "2040-01-05T07:00Z", "endedAt": "2040-01-05T08:00Z", "violationCount": 0, "overtimeAt": null}],
        "submissions": [], "ledger": [], "appeals": [], "violations": []}'::jsonb,
      'day', jsonb_build_object('date', p_date, 'quota', 0, 'windows', '[]'::jsonb),
      'discipline', '[{"kind": "sick_day", "at": "2040-01-05T08:00Z"}]'::jsonb),
    'restDays', jsonb_build_array(jsonb_build_object('date', p_date, 'kind', 'sick', 'requestedAt', '2040-01-05T08:00Z'))))
$$;
select is(pg_temp.sick(3, '2040-01-05'), false, 'TERM-08: another revision is refused');
select throws_like($$ select pg_temp.sick(7, '2040-01-04') $$, '%no such day%', 'TERM-08: never a day that is settled');
select is((select status::text from public.tasks where id = '40000000-0000-0000-0000-0000000000a1'), 'active', 'and then nothing is written');
select is(pg_temp.sick(7, '2040-01-05'), true, 'REST-05: stored');
select results_eq($$ select t.status::text, t.cancel_reason::text, s.ended_at, d.quota, d.windows, r.kind::text, x.kind::text
    from public.tasks t join public.sessions s on s.task_id = t.id
    join public.day_plans d on d.contract_id = t.contract_id and d.date = t.date
    join public.rest_days r on r.contract_id = t.contract_id and r.date = t.date
    join public.discipline_records x on x.user_id = t.user_id
    where t.id = '40000000-0000-0000-0000-0000000000a1' $$,
  $$ values ('cancelled', 'sick', '2040-01-05T08:00Z'::timestamptz, 0, '[]'::jsonb, 'sick', 'sick_day') $$, 'REST-05: task, session, day, rest day and record');
select is(pg_temp.revision('a1'), 8, 'as one change');
update public.day_plans set planned_at = null where contract_id = pg_temp.c('a1') and date = '2040-01-05';
select is(public.save_plan(pg_temp.c('a1'), '2040-01-05', 1, '2040-01-05T08:01Z', '{"quota": 1, "windows": []}', '[]'), false, 'TERM-08: a plan that was being made comes too late');

-- Only the API may call these.
select is(has_function_privilege(r, f, 'execute'), r = 'service_role', r || ' ' || f)
  from unnest(array['anon', 'authenticated', 'service_role']) r,
    unnest(array['public.load_terms(uuid, timestamptz)', 'public.save_terms(uuid, integer, jsonb)',
      'public.load_work(uuid)', 'public.load_locks(uuid, uuid, timestamptz)']) f;

select * from finish();
rollback;
