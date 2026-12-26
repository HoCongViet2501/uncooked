-- Onboarding writes to one draft contract per user (M6a, plan §17).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'draft@test.local');

select lives_ok($$ insert into public.contracts (id, user_id, playbook_slug, playbook_version, status)
  values ('10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', 'dev-leetcode', 1, 'draft') $$,
  'a draft needs only the playbook');
select throws_ok($$ insert into public.contracts (user_id, playbook_slug, playbook_version, status)
  values ('00000000-0000-0000-0000-0000000000d1', 'student-exam', 1, 'draft') $$,
  '23505', null, 'at most one draft per user');
select throws_ok($$ update public.contracts set status = 'active', signed_at = now()
  where id = '10000000-0000-0000-0000-0000000000d1' $$,
  '23514', null, 'an active contract needs goal, deadline, sentence, pace, budget and block mode');
select lives_ok($$ update public.contracts set status = 'active', signed_at = now(), goal = '{}', deadline = '2027-03-31',
  commitment_sentence = 'x', tasks_per_hour = 1.5, budget_min = 60, block_mode = 'blacklist'
  where id = '10000000-0000-0000-0000-0000000000d1' $$,
  'a complete draft can be signed');
select lives_ok($$ insert into public.contracts (user_id, playbook_slug, playbook_version, status)
  values ('00000000-0000-0000-0000-0000000000d1', 'student-exam', 1, 'draft') $$,
  'after signing, a new draft is allowed');

select * from finish();
rollback;
