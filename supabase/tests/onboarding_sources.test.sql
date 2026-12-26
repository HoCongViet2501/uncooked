-- Onboarding step 3: connections, materials and roadmap columns (M6b, plan §17).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'sources@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, status)
  values ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'student-exam', 1, 'draft');

select lives_ok($$ insert into public.connections (user_id, provider, external_username, verification_code)
  values ('00000000-0000-0000-0000-0000000000e1', 'leetcode', 'someone', 'uncooked-ab12cd34') $$,
  'a LeetCode connection waits for its code');
select throws_ok($$ update public.connections set repo = 'a/b' where provider = 'leetcode'
  and user_id = '00000000-0000-0000-0000-0000000000e1' $$, '23514', null, 'only GitHub has a repo');
select lives_ok($$ insert into public.connections (user_id, provider, external_username, verified_at, repo)
  values ('00000000-0000-0000-0000-0000000000e1', 'github', 'someone', now(), 'some-one/learning.log') $$,
  'a GitHub connection keeps the learning-log repo');
select throws_ok($$ update public.connections set repo = 'https://github.com/a/b' where provider = 'github'
  and user_id = '00000000-0000-0000-0000-0000000000e1' $$, '23514', null, 'repo is owner/name, not a URL');

insert into public.materials (user_id, contract_id, storage_path, title)
  values ('00000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1',
          '00000000-0000-0000-0000-0000000000e1/a.pdf', 'A');
select is((select domains from public.materials where title = 'A'), '{}'::text[], 'no domains by default');
select throws_ok($$ update public.materials set page_count = 0 where title = 'A' $$,
  '23514', null, 'a document has at least one page');

select is((select file_size_limit from storage.buckets where id = 'materials'), 10485760::bigint,
  'materials are limited to 10 MB (MATERIAL_LIMITS.MAX_BYTES)');
select is((select allowed_mime_types from storage.buckets where id = 'materials'),
  array['application/pdf'], 'materials are PDF only');

select * from finish();
rollback;
