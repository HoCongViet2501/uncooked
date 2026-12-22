-- Regression tests for the M4 review findings.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- 1. A function created later in public is not executable by clients by default.
create function public.probe_fn() returns int language sql as 'select 1';
select is(has_function_privilege('anon', 'public.probe_fn()', 'execute'), false, 'anon cannot run a new public function');
select is(has_function_privilege('authenticated', 'public.probe_fn()', 'execute'), false, 'authenticated cannot run a new public function');
drop function public.probe_fn();
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.prosecdef
             or has_function_privilege('anon', p.oid, 'execute')
             or has_function_privilege('authenticated', p.oid, 'execute'))), 0,
  'no public function is security definer or callable by clients');

-- 10. No client role can write any public table.
select is((select array_agg(tablename::text order by tablename) from pg_tables where schemaname = 'public'
           and (has_table_privilege('authenticated', format('%I.%I', schemaname, tablename), 'INSERT,UPDATE,DELETE,TRUNCATE')
             or has_table_privilege('anon', format('%I.%I', schemaname, tablename), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))),
  null, 'no public table is writable by authenticated or visible to anon');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
  commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a',
        'dev-leetcode', 1, '{}', '2027-03-31', 'x', 1.5, 60, 'blacklist', 'active', now());
insert into public.tasks (id, contract_id, user_id, date, task_type, title, timebox_min)
values ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a',
        '00000000-0000-0000-0000-00000000000a', '2026-12-07', 'lc_solve', 'x', 35);

-- 2. LAST_WARNING always names its contract.
select throws_ok($$ insert into public.notifications (user_id, kind, channel)
  values ('00000000-0000-0000-0000-00000000000a', 'LAST_WARNING', 'email') $$,
  '23514', null, 'LAST_WARNING needs a contract_id');

-- 3. Idempotent inserts work as plain ON CONFLICT targets (what PostgREST upsert emits).
select lives_ok($$ insert into public.notifications (user_id, kind, dedupe_key, channel)
  values ('00000000-0000-0000-0000-00000000000a', 'REMIND_START', 'k1', 'push'),
         ('00000000-0000-0000-0000-00000000000a', 'REMIND_START', 'k1', 'push')
  on conflict (user_id, kind, dedupe_key) do nothing $$, 'dedupe_key upsert target');
select is((select count(*)::int from public.notifications where dedupe_key = 'k1'), 1, 'keyed notification stored once');
select lives_ok($$ insert into public.notifications (user_id, contract_id, kind, channel)
  values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'LAST_WARNING', 'email'),
         ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'LAST_WARNING', 'email')
  on conflict (last_warning_contract_id) do nothing $$, 'LAST_WARNING upsert target');
select is((select count(*)::int from public.notifications where kind = 'LAST_WARNING'), 1, 'one LAST_WARNING stored');
select lives_ok($$ insert into public.violations (user_id, kind, window_date, window_id, at)
  values ('00000000-0000-0000-0000-00000000000a', 'late_start', '2026-12-07', '40000000-0000-0000-0000-00000000000a', now()),
         ('00000000-0000-0000-0000-00000000000a', 'late_start', '2026-12-07', '40000000-0000-0000-0000-00000000000a', now())
  on conflict (user_id, window_date, window_id) do nothing $$, 'late_start upsert target');
select lives_ok($$ insert into public.violations (user_id, kind, gap_started_at, at)
  values ('00000000-0000-0000-0000-00000000000a', 'heartbeat_gap', '2026-12-07T13:10Z', now()),
         ('00000000-0000-0000-0000-00000000000a', 'heartbeat_gap', '2026-12-07T13:10Z', now())
  on conflict (user_id, gap_started_at) do nothing $$, 'heartbeat_gap upsert target');
select throws_ok($$ insert into public.violations (user_id, kind, domain, window_date, at)
  values ('00000000-0000-0000-0000-00000000000a', 'off_task', 'x.com', '2026-12-07', now()) $$,
  '23514', null, 'window columns only on late_start');

-- 9. off_task names its session and domain.
select throws_ok($$ insert into public.violations (user_id, kind, at)
  values ('00000000-0000-0000-0000-00000000000a', 'off_task', now()) $$,
  '23514', null, 'off_task needs a session and a domain');

-- 6. Columns core treats as always set.
select col_not_null('public', 'tasks', 'timebox_min', 'tasks.timebox_min is required');
select throws_ok($$ update public.contracts set signed_at = null where id = '10000000-0000-0000-0000-00000000000a' $$,
  '23514', null, 'a signed contract keeps signed_at');

-- 7. Submission files live under the owner's folder.
select throws_ok($$ insert into public.submissions (task_id, user_id, attempt_no, submitted_at, storage_path)
  values ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 1, now(),
          '00000000-0000-0000-0000-00000000000b/photo.jpg') $$,
  '23514', null, 'storage_path must start with the owner''s folder');

-- 8. Storage paths with ".." are not readable through the owner policy.
insert into storage.objects (bucket_id, name) values
  ('submissions', '00000000-0000-0000-0000-00000000000a/../00000000-0000-0000-0000-00000000000b/x.jpg');
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from storage.objects where name like '%..%'), 0, 'paths with .. are not readable');
reset role;

-- 4. Indexes for cascades and owner reads.
select has_index('public', t, i, i) from (values
  ('sessions', 'sessions_task'), ('debt_ledger', 'debt_ledger_task'), ('violations', 'violations_session'),
  ('tasks', 'tasks_origin'), ('submissions', 'submissions_user'), ('sessions', 'sessions_user'),
  ('day_plans', 'day_plans_user'), ('violations', 'violations_user'), ('notifications', 'notifications_user'),
  ('day_plans', 'day_plans_planning')) as v(t, i);

select * from finish();
rollback;
