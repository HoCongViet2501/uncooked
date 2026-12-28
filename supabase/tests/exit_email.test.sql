-- Ending a contract and sending mail (M14a, OUT-01 to OUT-11).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- e1: two browsers. e2: one browser. e3: address not confirmed, contract given up. e4: contract ended before.
insert into auth.users (id, email, email_confirmed_at)
  select ('00000000-0000-0000-0000-0000000000' || n)::uuid, n || '@exit.local', case when n <> 'e3' then '2039-01-01Z'::timestamptz end
  from unnest(array['e1', 'e2', 'e3', 'e4']) n;
update public.profiles set locale = 'en' where id = '00000000-0000-0000-0000-0000000000e4';
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline, commitment_sentence, tasks_per_hour,
    budget_min, block_mode, status, signed_at, current_streak, last_warning_sent_at)
  select ('10000000-0000-0000-0000-0000000000' || n)::uuid, ('00000000-0000-0000-0000-0000000000' || n)::uuid,
    'dev-leetcode', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist',
    (case when n in ('e3', 'e4') then 'abandoned' else 'active' end)::public.contract_status, '2039-10-01T03:00Z', 4,
    case when n in ('e3', 'e4') then '2040-01-05T10:07Z'::timestamptz end
  from unnest(array['e1', 'e2', 'e3', 'e4']) n;
create function pg_temp.c(n text) returns uuid language sql as $$ select ('10000000-0000-0000-0000-0000000000' || n)::uuid $$;
create function pg_temp.u(n text) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000000' || n)::uuid $$;
insert into public.devices (user_id, token_hash, uninstall_token_hash, last_sync_at, last_heartbeat_at) values
  (pg_temp.u('e1'), 'e1-a', 'bye-e1-a', '2040-01-05T10:00Z', '2040-01-05T10:00Z'),
  (pg_temp.u('e1'), 'e1-b', 'bye-e1-b', '2040-01-04T10:00Z', '2040-01-04T10:05Z'),
  (pg_temp.u('e1'), null, null, '2040-01-05T11:00Z', '2040-01-05T11:00Z'),
  (pg_temp.u('e2'), 'e2-a', 'bye-e2-a', '2040-01-05T10:00Z', null),
  (pg_temp.u('e4'), 'e4-a', 'bye-e4-a', '2040-01-05T10:00Z', null);

-- OUT-01: the numbers.
insert into public.tasks (id, contract_id, user_id, date, task_type, title, timebox_min, status, is_debt, debt_since, passed_at) values
  ('40000000-0000-0000-0000-0000000000e1', pg_temp.c('e1'), pg_temp.u('e1'), '2040-01-04', 'lc_solve', 'passed', 30, 'passed', false, null, '2040-01-04T13:30Z'),
  ('40000000-0000-0000-0000-0000000000e2', pg_temp.c('e1'), pg_temp.u('e1'), '2039-12-01', 'lc_solve', 'long ago', 30, 'passed', false, null, '2039-12-01T13:30Z'),
  ('40000000-0000-0000-0000-0000000000e3', pg_temp.c('e1'), pg_temp.u('e1'), '2040-01-03', 'lc_solve', 'owed', 45, 'active', true, '2040-01-03', null),
  ('40000000-0000-0000-0000-0000000000e4', pg_temp.c('e1'), pg_temp.u('e1'), '2039-12-01', 'lc_solve', 'paid debt', 30, 'passed', true, '2039-12-01', '2039-12-02T13:30Z'),
  ('40000000-0000-0000-0000-0000000000e5', pg_temp.c('e2'), pg_temp.u('e2'), '2040-01-04', 'lc_solve', 'not theirs', 30, 'passed', false, null, '2040-01-04T13:30Z'),
  ('40000000-0000-0000-0000-0000000000e6', pg_temp.c('e1'), pg_temp.u('e1'), '2040-01-02', 'lc_solve', 'owed, waits for its grade', 30, 'submitted', true, '2040-01-02', null);
insert into public.sessions (task_id, user_id, started_at, ended_at) values
  ('40000000-0000-0000-0000-0000000000e1', pg_temp.u('e1'), '2040-01-04T13:00Z', '2040-01-04T13:30Z'),
  ('40000000-0000-0000-0000-0000000000e2', pg_temp.u('e1'), '2039-12-01T13:00Z', '2039-12-01T13:30Z'),
  ('40000000-0000-0000-0000-0000000000e3', pg_temp.u('e1'), '2040-01-05T11:50Z', null);
create function pg_temp.at(k text, p_hash text default null) returns jsonb language sql as $$
  select public.load_exit(case when p_hash is null then pg_temp.u(k) end, p_hash, '2040-01-05T12:00Z', 30) $$;
select results_eq($$ select x ->> 'id', x ->> 'revision', x ->> 'status', x -> 'work' ->> 'passed', x -> 'work' ->> 'debts', x -> 'work' ->> 'streak'
    from (select pg_temp.at('e1') -> 'contract' as x) q $$,
  $$ values (pg_temp.c('e1')::text, '0', 'active', '1', '2', '4') $$, 'OUT-01: what passed in 30 days, what is owed, the streak; of this contract');
select results_eq($$ select s ->> 'timeboxMin', (s ->> 'active')::boolean, s ->> 'endedAt' is null
    from jsonb_array_elements(pg_temp.at('e1') -> 'contract' -> 'work' -> 'sessions') s $$,
  $$ values ('30', false, false), ('45', true, true) $$, 'OUT-01: the sessions of 30 days, also the open one');
select is(pg_temp.at('e4') -> 'contract', 'null'::jsonb, 'nothing to end without an active contract');
select is(pg_temp.at('e1') -> 'otherSeenAt', 'null'::jsonb, 'a signed-in user has no browser in question');

-- EXIT-02, OUT-04: by token.
select is(pg_temp.at(null, 'bye-e1-a') -> 'contract' ->> 'id', pg_temp.c('e1')::text, 'EXIT-02: the token names the contract');
select is((pg_temp.at(null, 'bye-e1-a') ->> 'otherSeenAt')::timestamptz, '2040-01-04T10:05Z'::timestamptz, 'EXIT-02: when another browser was last heard of; OUT-04: not one that was removed');
select is(pg_temp.at(null, 'bye-e2-a') -> 'otherSeenAt', 'null'::jsonb, 'EXIT-02: no other browser');
select is(pg_temp.at(null, 'e1-a'), null, 'SIG-09: the token of the lock state opens nothing here');
select is(pg_temp.at(null, 'rubbish'), null, 'EXIT-05: nor does another');
select is(public.load_exit(null, null, '2040-01-05T12:00Z', 30), null, 'nor nobody');
select is(pg_temp.at(null, 'bye-e4-a') -> 'contract', 'null'::jsonb, 'EXIT-05: a token without an active contract');

create function pg_temp.leave(k text, p_revision integer, p_status text, p_hash text, p_discipline jsonb default '[]') returns boolean language sql as $$
  select public.end_contract(case when k is not null then pg_temp.c(k) end, p_revision, p_status::public.contract_status, case when p_status <> 'active' then '2040-01-05T12:00Z'::timestamptz end, p_discipline, p_hash) $$;
select is(pg_temp.leave('e1', 5, 'terminated', null), false, 'OUT-03: refused if the contract changed');
select is(pg_temp.leave('e1', 5, 'abandoned', 'bye-e1-a'), false, 'OUT-03: also with a token');
select is(pg_temp.leave('e1', 0, 'abandoned', 'bye-e2-a'), false, 'the token of somebody else ends nothing');
select is(pg_temp.leave('e1', 0, 'draft', null), false, 'a contract cannot go anywhere else');
select is(pg_temp.leave('e1', 0, 'active', null), false, 'and staying is something for a token only');
select is((select count(*)::int from public.devices where uninstall_token_hash like 'bye-e%'), 4, 'OUT-03: and no token was used up');
select is(pg_temp.leave('e1', 0, 'active', 'bye-e1-a'), true, 'OUT-04: a browser is forgotten, the contract stays');
select is(pg_temp.leave('e1', 0, 'active', 'bye-e1-b'), false, 'OUT-03: another browser that decided before that has to decide again');
select is((select count(*)::int from public.devices where token_hash = 'e1-a' or uninstall_token_hash = 'bye-e1-a'), 0, 'OUT-04: with both its tokens');
select is(pg_temp.leave(null, null, null, 'bye-e1-a'), false, 'EXIT-05: once');
select is(pg_temp.leave(null, null, null, 'bye-e4-a'), true, 'OUT-04: also a browser without a contract');
select is(pg_temp.leave(null, null, null, null), false, 'nothing to do is not a success');
select results_eq($$ select status::text, last_warning_sent_at from public.contracts where id = pg_temp.c('e1') $$, $$ values ('active', null::timestamptz) $$, 'OUT-04: still active, nobody was warned');
select is(pg_temp.leave('e1', 1, 'abandoned', 'bye-e1-b', '[{"kind": "abandoned", "at": "2040-01-05T12:00Z"}]'), true, 'EXIT-02: given up');
select results_eq($$ select c.status::text, c.last_warning_sent_at, c.revision, r.kind::text, r.at from public.contracts c
    join public.discipline_records r on r.user_id = c.user_id where c.id = pg_temp.c('e1') $$,
  $$ values ('abandoned', '2040-01-05T12:00Z'::timestamptz, 2, 'abandoned', '2040-01-05T12:00Z'::timestamptz) $$, 'OUT-03: status, warning and record');
select is((select count(*)::int from public.notifications where contract_id = pg_temp.c('e1')), 0, 'EXIT-02: no mail');
select is(pg_temp.leave('e2', 0, 'terminated', null), true, 'EXIT-01: ended in the app');
select is(pg_temp.leave('e2', 1, 'terminated', null), false, 'once');
select is((select count(*)::int from public.discipline_records where user_id = pg_temp.u('e2')), 0, 'EXIT-01: leaves no record');

-- OUT-02: a lock belongs to the user, so signing again does not escape it. e2 signs again.
insert into public.lockdowns (user_id, kind, starts_at, ends_at) values (pg_temp.u('e2'), 'bankrupt', '2040-01-05T00:00Z', '2040-01-07T00:00Z');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline, commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
  values (pg_temp.c('e9'), pg_temp.u('e2'), 'dev-leetcode', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist', 'active', '2040-01-05T13:00Z');
select is(jsonb_array_length(public.load_locks(pg_temp.u('e2'), null, '2040-01-05T13:00Z') -> 'lockdowns'), 1, 'OUT-02: the lock holds under the next contract');

-- OUT-07 to OUT-10: the outbox.
insert into public.notifications (id, user_id, contract_id, kind, channel, created_at, tried_at, status) values
  ('70000000-0000-0000-0000-0000000000e3', pg_temp.u('e3'), pg_temp.c('e3'), 'LAST_WARNING', 'email', '2040-01-05T10:07Z', null, 'pending'),
  ('70000000-0000-0000-0000-0000000000e4', pg_temp.u('e4'), pg_temp.c('e4'), 'LAST_WARNING', 'email', '2040-01-05T10:08Z', null, 'pending'),
  ('70000000-0000-0000-0000-0000000000e5', pg_temp.u('e4'), null, 'OTHER', 'email', '2040-01-04T11:00Z', null, 'pending'),
  ('70000000-0000-0000-0000-0000000000e6', pg_temp.u('e4'), null, 'OTHER', 'email', '2040-01-05T11:00Z', '2040-01-05T11:31Z', 'pending'),
  ('70000000-0000-0000-0000-0000000000e7', pg_temp.u('e4'), null, 'OTHER', 'email', '2040-01-05T11:00Z', '2040-01-05T11:29Z', 'pending'),
  ('70000000-0000-0000-0000-0000000000e8', pg_temp.u('e4'), null, 'OTHER', 'email', '2040-01-05T11:00Z', null, 'sent'),
  ('70000000-0000-0000-0000-0000000000e9', pg_temp.u('e2'), pg_temp.c('e2'), 'LAST_WARNING', 'email', '2040-01-05T10:09Z', null, 'pending');
insert into public.tasks (contract_id, user_id, date, task_type, title, timebox_min, status, passed_at) values
  (pg_temp.c('e4'), pg_temp.u('e4'), '2039-12-06', 'lc_solve', 'just in', 30, 'passed', '2039-12-06T11:00Z'),
  (pg_temp.c('e4'), pg_temp.u('e4'), '2039-12-06', 'lc_solve', 'too old', 30, 'passed', '2039-12-06T10:00Z');
create function pg_temp.claim(p_limit integer) returns setof jsonb language sql as $$
  select jsonb_array_elements(public.claim_emails('2040-01-05T12:00Z', '2040-01-04T13:00Z', '2040-01-05T11:30Z', 30, p_limit)) $$;
savepoint claims;
select is((select count(*)::int from pg_temp.claim(1)), 1, 'the limit holds');
rollback to savepoint claims;
set local role service_role;
create temporary table taken as select x from jsonb_array_elements(public.claim_emails('2040-01-05T12:00Z', '2040-01-04T13:00Z',
  '2040-01-05T11:30Z', 30, 1000)) x where x ->> 'id' like '70000000-%e_';
reset role;
select results_eq($$ select right(x ->> 'id', 2), x ->> 'kind', x ->> 'locale', x ->> 'to', x -> 'contract' ->> 'status', x -> 'contract' -> 'work' ->> 'passed', (x ->> 'signedAgain')::boolean from taken order by 1 $$,
  $$ values ('e3', 'LAST_WARNING', 'vi', null::text, 'abandoned', '0', false), ('e4', 'LAST_WARNING', 'en', 'e4@exit.local', 'abandoned', '1', false),
    ('e7', 'OTHER', 'en', 'e4@exit.local', null, null, false), ('e9', 'LAST_WARNING', 'vi', 'e2@exit.local', 'terminated', '1', true) $$,
  'OUT-07: confirmed addresses only; the numbers of the day it ended (OUT-10); OUT-08: not what is being tried');
select is((select status::text from public.notifications where id = '70000000-0000-0000-0000-0000000000e5'), 'suppressed', 'OUT-09: too old');
select is_empty($$ select * from pg_temp.claim(1000) x where x ->> 'id' like '70000000-%e_' $$, 'OUT-07: taken once');
select lives_ok($$ select public.finish_emails('[{"id": "70000000-0000-0000-0000-0000000000e3", "status": "suppressed"},
  {"id": "70000000-0000-0000-0000-0000000000e4", "status": "sent"}, {"id": "70000000-0000-0000-0000-0000000000e8", "status": "failed"}]', '2040-01-05T12:01Z') $$, 'how it went');
select results_eq($$ select right(id::text, 2), status::text, sent_at from public.notifications where id::text like '70000000-%e_' order by 1 $$,
  $$ values ('e3', 'suppressed', null::timestamptz), ('e4', 'sent', '2040-01-05T12:01Z'), ('e5', 'suppressed', null), ('e6', 'pending', null), ('e7', 'pending', null), ('e8', 'sent', null), ('e9', 'pending', null) $$,
  'OUT-08: what is not named stays pending; what was sent stays sent');

-- Only apps/api calls these.
select is(has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute'), false, f || ' is not for clients')
  from unnest(array['public.exit_work(uuid, timestamptz, integer)', 'public.load_exit(uuid, text, timestamptz, integer)',
    'public.end_contract(uuid, integer, public.contract_status, timestamptz, jsonb, text)', 'private.confirmed_email(uuid)',
    'public.claim_emails(timestamptz, timestamptz, timestamptz, integer, integer)', 'public.finish_emails(jsonb, timestamptz)']) f;
select is(has_schema_privilege('authenticated', 'private', 'usage') or has_schema_privilege('anon', 'private', 'usage'), false, 'OUT-07: nor is the schema with the addresses');
select is(has_table_privilege('service_role', 'auth.users', 'select'), false, 'addresses are read through one function');

select * from finish();
rollback;
