-- Onboarding step 4: one placement per contract, with its start and AI source (M6c, ONB-07).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'placement@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, status)
  values ('10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f1', 'student-exam', 1, 'draft');

select lives_ok($$ insert into public.assessments (contract_id, user_id, kind, items, started_at, model, prompt_version)
  values ('10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f1', 'placement', '{}',
          '2026-12-26T02:00:00Z', 'm', 'placement-quiz@1') $$, 'a placement keeps its start and source');
select throws_ok($$ insert into public.assessments (contract_id, user_id, kind, items, started_at)
  values ('10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f1', 'placement', '{}', now()) $$,
  '23505', null, 'ONB-07: one placement per contract');
select throws_ok($$ update public.contracts set level = 'expert' where id = '10000000-0000-0000-0000-0000000000f1' $$,
  '23514', null, 'level is one of the three levels of core');
select lives_ok($$ update public.contracts set level = 'intermediate' where id = '10000000-0000-0000-0000-0000000000f1' $$,
  'a known level is accepted');

delete from public.contracts where id = '10000000-0000-0000-0000-0000000000f1';
select is((select count(*) from public.assessments where user_id = '00000000-0000-0000-0000-0000000000f1'), 0::bigint,
  'replacing the draft removes its placement');

select * from finish();
rollback;
