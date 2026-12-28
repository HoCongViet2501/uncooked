-- Row level security, privileges and storage (M4 Task 5, CLAUDE.md rules 6–7, plan §20).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixture: users A and B, each with one row in every user-data table.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');

create function pg_temp.fill(u uuid, c uuid, t uuid, s uuid, x text) returns void language plpgsql as $$
declare sid uuid;
begin
  update public.profiles set timezone = 'Asia/Ho_Chi_Minh' where id = u;
  insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
    commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
  values (c, u, 'dev-leetcode', 1, '{}', '2027-03-31', 'x', 1.5, 60, 'blacklist', 'active', now());
  insert into public.schedule_windows (contract_id, user_id, weekday, start_time, end_time) values (c, u, 1, '20:00', '21:00');
  insert into public.protected_blocks (contract_id, user_id, weekday, start_time, end_time) values (c, u, 1, '23:00', '24:00');
  insert into public.blocklists (contract_id, user_id, custom_domains) values (c, u, '{youtube.com}');
  insert into public.contract_changes (contract_id, user_id, ops, change_group, kind, requested_at, effective_at)
    values (c, u, '[]', 'blocking', 'relax', now(), now());
  insert into public.timezone_changes (user_id, from_tz, to_tz, requested_at, effective_at) values (u, 'Asia/Ho_Chi_Minh', 'Asia/Tokyo', now(), now());
  insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, quota, quota_ref)
    values (c, u, '2026-12-07', 'Asia/Ho_Chi_Minh', '2026-12-06T17:00Z', '2026-12-07T17:00Z', 2, 2);
  insert into public.rest_days (contract_id, user_id, date, kind, requested_at) values (c, u, '2026-12-20', 'planned', now());
  insert into public.tasks (id, contract_id, user_id, date, task_type, title, timebox_min) values (t, c, u, '2026-12-07', 'lc_solve', 'x', 35);
  insert into public.quizzes (task_id, user_id, version, items, answers) values (t, u, 1, '[]', '[1, 2, 3]');
  insert into public.submissions (id, task_id, user_id, attempt_no, submitted_at) values (s, t, u, 1, now());
  insert into public.sessions (task_id, user_id, started_at) values (t, u, now()) returning id into sid;
  insert into public.violations (user_id, session_id, kind, domain, at) values (u, sid, 'off_task', 'reddit.com', now());
  insert into public.debt_ledger (contract_id, user_id, task_id, delta, reason, at) values (c, u, t, 1, 'unfinished', now());
  insert into public.appeals (user_id, submission_id, requested_at) values (u, s, now());
  insert into public.unlocks (user_id, requested_at, eligible_at) values (u, now(), now());
  insert into public.lockdowns (user_id, kind, starts_at, ends_at) values (u, 'voluntary', now(), now() + interval '1 hour');
  insert into public.discipline_records (user_id, kind, at) values (u, 'bankruptcy', now());
  insert into public.devices (user_id, uninstall_token_hash) values (u, x);
  insert into public.usage_daily (user_id, date) values (u, '2026-12-07');
  insert into public.ai_calls (user_id, day, calls) values (u, '2026-12-07', 1);
  insert into public.notifications (user_id, contract_id, kind, channel) values (u, c, 'WEEKLY_REPORT', 'email');
  insert into public.weekly_reports (user_id, week_start, stats) values (u, '2026-12-07', '{}');
  insert into public.connections (user_id, provider, external_username) values (u, 'leetcode', x);
  insert into public.materials (user_id, contract_id, storage_path, title) values (u, c, u::text || '/outline.pdf', 'Outline');
  insert into public.roadmap_weeks (contract_id, user_id, week_index, objectives) values (c, u, 0, '[]');
  insert into public.assessments (contract_id, user_id, kind, items) values (c, u, 'placement', '[{"answer": 2}]');
  insert into storage.objects (bucket_id, name) values ('materials', u::text || '/outline.pdf'), ('submissions', u::text || '/photo.jpg');
end $$;
select pg_temp.fill('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a',
                    '20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'a');
select pg_temp.fill('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b',
                    '20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 'b');

-- Every public table has RLS on (catches a new table that forgot it).
select is(
  (select array_agg(tablename::text order by tablename) from pg_tables where schemaname = 'public' and not rowsecurity),
  null, 'every public table has row level security');

-- Counts rows visible to the caller; SECURITY INVOKER so RLS and grants apply.
create function pg_temp.visible(tbl text, owner_col text, owner uuid) returns integer
language plpgsql as $$
declare n integer;
begin
  execute format('select count(*)::int from public.%I where %I = $1', tbl, owner_col) into n using owner;
  return n;
end $$;
grant execute on function pg_temp.visible(text, text, uuid) to authenticated, anon;

create temporary table readable (tbl text, owner_col text) on commit drop;
insert into readable
select table_name, case when table_name = 'profiles' then 'id' else 'user_id' end
from information_schema.columns
where table_schema = 'public' and column_name in ('user_id', 'id')
  and table_name not in ('quizzes', 'assessments', 'device_usage')
  and (column_name = 'user_id' or table_name = 'profiles');
grant select on readable to authenticated, anon;

-- As user A.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';

select is(pg_temp.visible(tbl, owner_col, '00000000-0000-0000-0000-00000000000a'), 1, tbl || ': A reads its own row')
from readable order by tbl;
select is(pg_temp.visible(tbl, owner_col, '00000000-0000-0000-0000-00000000000b'), 0, tbl || ': A reads none of B''s rows')
from readable order by tbl;

-- Clients never write, not even their own rows (Q1).
select throws_ok($$ update public.tasks set status = 'passed' where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  '42501', null, 'A cannot mark its own task passed');
select throws_ok($$ delete from public.debt_ledger where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  '42501', null, 'A cannot delete its own debt rows');
select throws_ok($$ insert into public.debt_ledger (contract_id, user_id, delta, reason, at)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', -1, 'paid', now()) $$,
  '42501', null, 'A cannot insert ledger rows');
select throws_ok($$ update public.contracts set budget_min = 999 where user_id = '00000000-0000-0000-0000-00000000000a' $$,
  '42501', null, 'A cannot change its own contract');
select throws_ok($$ update public.profiles set timezone = 'UTC' where id = '00000000-0000-0000-0000-00000000000a' $$,
  '42501', null, 'A cannot change its own profile directly');

-- Quiz answers and placement items never reach a client, not even the owner's (rule 6).
select throws_ok($$ select * from public.quizzes $$, '42501', null, 'quizzes are not readable by clients');
select throws_ok($$ select * from public.assessments $$, '42501', null, 'assessments are not readable by clients');
select throws_ok($$ select * from public.device_usage $$, '42501', null, 'device_usage is not readable by clients');
select throws_ok($$ select token_hash from public.devices $$, '42501', null, 'EXT-01: the hash of a device token is not readable by clients');
select throws_ok($$ select uninstall_token_hash from public.devices $$, '42501', null, 'the hash of an uninstall token is not readable by clients');

-- Storage: own folder only, no direct upload (Q3).
select is((select count(*)::int from storage.objects where bucket_id in ('materials', 'submissions')
           and name like '00000000-0000-0000-0000-00000000000a/%'), 2, 'A reads its own files');
select is((select count(*)::int from storage.objects where bucket_id in ('materials', 'submissions')
           and name like '00000000-0000-0000-0000-00000000000b/%'), 0, 'A reads none of B''s files');
select throws_ok($$ insert into storage.objects (bucket_id, name)
  values ('submissions', '00000000-0000-0000-0000-00000000000a/upload.jpg') $$,
  '42501', null, 'A cannot upload directly; uploads use signed URLs from the API');

-- Anonymous clients read nothing.
reset role;
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$ select * from public.tasks $$, '42501', null, 'anon cannot read tasks');
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon cannot read profiles');
select is((select count(*)::int from storage.objects), 0, 'anon reads no files');

reset role;
select is((select bool_or(public) from storage.buckets where id in ('materials', 'submissions')), false,
  'materials and submissions buckets are private');

select * from finish();
rollback;
