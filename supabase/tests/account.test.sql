begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

-- ACC-02: whatever a table keeps about a user goes with the user.
select is_empty($$
  select c.table_name from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
  where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.column_name = 'user_id'
    and not exists (select 1 from pg_constraint k where k.contype = 'f' and k.confdeltype = 'c'
      and k.conrelid = format('public.%I', c.table_name)::regclass and k.confrelid = 'auth.users'::regclass)
  $$, 'ACC-02: every table with a user_id cascades from the user');
select is((select string_agg(t.table_name, ' ' order by t.table_name) from information_schema.tables t
  where t.table_schema = 'public' and t.table_type = 'BASE TABLE' and not exists (select 1 from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'user_id')),
  'pool_candidates profiles', 'ACC-02: only the shared pool and the profile have no user_id');

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000000', 'acc00000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'one@account.local', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'acc00000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'two@account.local', '{}');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, level, deadline, commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
  select ('cc' || substr(id::text, 3))::uuid, id, 'dev-leetcode', 1, '{}', 'beginner', '2041-01-01', 's', 1, 60, 'blacklist', 'active', '2040-01-01T00:00Z'
  from auth.users where email like '%@account.local';
insert into public.tasks (id, contract_id, user_id, date, task_type, title, timebox_min, status)
  select ('dd' || substr(id::text, 3))::uuid, ('cc' || substr(id::text, 3))::uuid, id, '2040-01-02', 'lc_solve', 't', 30, 'scheduled'
  from auth.users where email like '%@account.local';
insert into public.lockdowns (user_id, kind, starts_at, ends_at)
  select id, 'voluntary', '2040-01-01T00:00Z', '2040-01-09T00:00Z' from auth.users where email like '%@account.local';
insert into public.discipline_records (user_id, kind, at)
  select id, 'abandoned', '2040-01-01T00:00Z' from auth.users where email like '%@account.local';
insert into public.materials (user_id, storage_path, title) values
  ('acc00000-0000-4000-8000-000000000001', 'acc00000-0000-4000-8000-000000000001/draft/book.pdf', 'book'),
  ('acc00000-0000-4000-8000-000000000002', 'acc00000-0000-4000-8000-000000000002/draft/kept.pdf', 'kept');
insert into public.submissions (task_id, user_id, attempt_no, submitted_at, kind, payload, storage_path) values
  ('ddc00000-0000-4000-8000-000000000002', 'acc00000-0000-4000-8000-000000000002', 1, '2040-01-02T00:00Z', 'image', '{}',
    'acc00000-0000-4000-8000-000000000002/task/kept.jpg');
insert into storage.objects (bucket_id, name, created_at) values
  ('materials', 'acc00000-0000-4000-8000-000000000002/draft/kept.pdf', '2040-01-01T00:00Z'),
  ('materials', 'acc00000-0000-4000-8000-000000000001/draft/book.pdf', '2040-01-01T00:00Z'),
  ('submissions', 'acc00000-0000-4000-8000-000000000001/task/loose.jpg', '2040-01-02T00:00Z'),
  ('submissions', 'acc00000-0000-4000-8000-000000000002/task/kept.jpg', '2040-01-01T00:00Z'),
  ('submissions', 'acc00000-0000-4000-8000-000000000002/task/new.jpg', '2040-01-05T00:00Z');
create function pg_temp.paths(p jsonb) returns text language sql as $$
  select string_agg((x ->> 'bucket') || ':' || right(x ->> 'path', 9), ' ' order by x ->> 'path') from jsonb_array_elements(p) x
  where x ->> 'path' like 'acc00000-%' $$;
grant execute on function pg_temp.paths(jsonb) to service_role;

set local role service_role;
select is(pg_temp.paths(public.user_files('acc00000-0000-4000-8000-000000000001', 10)), 'materials:/book.pdf submissions:loose.jpg', 'ACC-02: files of both buckets, in any folder of the user');
select is(jsonb_array_length(public.user_files('acc00000-0000-4000-8000-000000000001', 1)), 1, 'the limit holds');
select is(public.user_files('acc00000-0000-4000-8000-000000000009', 10), '[]'::jsonb, 'nobody, no files');
select is(pg_temp.paths(public.orphan_files('2040-01-04T00:00Z', 1000)), 'submissions:loose.jpg', 'ACC-04: a file without a row, and old enough');
reset role;

select lives_ok($$ delete from auth.users where id = 'acc00000-0000-4000-8000-000000000001' $$, 'ACC-01: with an active contract and in a lockdown');
create function pg_temp.left_of(p_user uuid) returns bigint language plpgsql as $$
declare r record; n bigint; total bigint := 0;
begin
  for r in select c.table_name, c.column_name from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and (c.column_name = 'user_id' or (c.table_name = 'profiles' and c.column_name = 'id'))
  loop execute format('select count(*) from public.%I where %I = $1', r.table_name, r.column_name) into n using p_user; total := total + n; end loop;
  return total;
end $$;
select is(pg_temp.left_of('acc00000-0000-4000-8000-000000000001'), 0::bigint, 'ACC-02: nothing is left');
select cmp_ok(pg_temp.left_of('acc00000-0000-4000-8000-000000000002'), '>', 5::bigint, 'ACC-02: others keep everything');
select is(pg_temp.paths(public.orphan_files('2040-01-04T00:00Z', 1000)), 'materials:/book.pdf submissions:loose.jpg', 'ACC-04: now the files of the deleted account');

select is(has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute'), false, f || ' is not for clients')
  from unnest(array['public.user_files(uuid, integer)', 'public.orphan_files(timestamptz, integer)']) f;

select * from finish();
rollback;
