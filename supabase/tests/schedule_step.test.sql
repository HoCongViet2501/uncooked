-- Onboarding steps 5 and 6: schedule and deadline are stored together, drafts only (M7a).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a7', 'schedule@test.local'),
  ('00000000-0000-0000-0000-0000000000b7', 'other@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, status, goal, deadline)
  values ('10000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-0000000000a7', 'student-exam', 1, 'draft',
          '{"statement": "s", "deadline": "2027-03-01"}', '2027-03-01');
insert into public.roadmap_weeks (contract_id, user_id, week_index, objectives, model, prompt_version) values
  ('10000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-0000000000a7', 0, '{"title": "a"}', 'm', 'roadmap@2'),
  ('10000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-0000000000a7', 1, '{"title": "b"}', 'm', 'roadmap@2');

select ok(public.save_schedule('00000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7',
  '[{"weekday": 1, "start": "20:00", "end": "22:00"}, {"weekday": 2, "start": "23:00", "end": "24:00"}]',
  '[{"weekday": 7, "start": "00:00", "end": "06:00", "label": "sleep"}]'), 'ONB-11: a draft stores its schedule');
select ok(public.save_schedule('00000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7',
  '[{"weekday": 3, "start": "20:00", "end": "22:00"}]', '[]'), 'saving again works');
select results_eq(
  $$ select weekday::int, start_time::text, end_time::text from public.schedule_windows where contract_id = '10000000-0000-0000-0000-0000000000a7' $$,
  $$ values (3, '20:00', '22:00') $$, 'ONB-11: saving again replaces the windows');
select is((select count(*) from public.protected_blocks where contract_id = '10000000-0000-0000-0000-0000000000a7'), 0::bigint,
  'ONB-11: and the protected hours');
select throws_ok($$ select public.save_schedule('00000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7',
  '[{"weekday": 8, "start": "20:00", "end": "22:00"}]', '[]') $$, '23514', null, 'an invalid weekday is refused');
select is((select count(*) from public.schedule_windows where contract_id = '10000000-0000-0000-0000-0000000000a7'), 1::bigint,
  'a refused save keeps the old schedule');
select ok(not public.save_schedule('00000000-0000-0000-0000-0000000000b7', '10000000-0000-0000-0000-0000000000a7',
  '[]', '[]'), 'another user cannot touch the draft');

select ok(not public.extend_deadline('00000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7',
  '2027-02-01', '2027-04-01', '[]'), 'ONB-13: refused when the deadline changed meanwhile');
savepoint cleared;
delete from public.roadmap_weeks where contract_id = '10000000-0000-0000-0000-0000000000a7';
select ok(not public.extend_deadline('00000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7',
  '2027-03-01', '2027-04-01', '[{"title": "a"}]'), 'ONB-13: refused when another tab cleared the roadmap');
select is((select deadline::text from public.contracts where id = '10000000-0000-0000-0000-0000000000a7'), '2027-03-01',
  'ONB-13: and the deadline stays');
rollback to savepoint cleared;
select ok(public.extend_deadline('00000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7',
  '2027-03-01', '2027-04-01', '[{"title": "a"}, {"title": "a"}, {"title": "b"}]'), 'ONB-13: the deadline moves');
select results_eq(
  $$ select deadline::text, goal ->> 'deadline', goal ->> 'statement' from public.contracts where id = '10000000-0000-0000-0000-0000000000a7' $$,
  $$ values ('2027-04-01', '2027-04-01', 's') $$, 'ONB-13: column and goal agree');
select results_eq(
  $$ select week_index, objectives ->> 'title', model, prompt_version from public.roadmap_weeks
     where contract_id = '10000000-0000-0000-0000-0000000000a7' order by week_index $$,
  $$ values (0, 'a', 'm', 'roadmap@2'), (1, 'a', 'm', 'roadmap@2'), (2, 'b', 'm', 'roadmap@2') $$,
  'ONB-13: the roadmap is stretched and keeps its source');

update public.contracts set status = 'active', signed_at = now(), commitment_sentence = 'x', tasks_per_hour = 1,
  budget_min = 60, block_mode = 'blacklist' where id = '10000000-0000-0000-0000-0000000000a7';
select ok(not public.save_schedule('00000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7', '[]', '[]'),
  'a signed contract is not a draft any more');
select ok(not public.extend_deadline('00000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7',
  '2027-04-01', '2027-05-01', '[]'), 'nor can its deadline move this way');

select is(has_function_privilege(r, f, 'execute'), r = 'service_role', f || ' for ' || r)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['public.save_schedule(uuid, uuid, jsonb, jsonb)',
               'public.extend_deadline(uuid, uuid, date, date, jsonb)']) as f;

select * from finish();
rollback;
