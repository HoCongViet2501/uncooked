-- Onboarding steps 7 and 8: the blocklist, and signing in one step (M7b).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a8', 'sign@test.local'),
  ('00000000-0000-0000-0000-0000000000b8', 'other-sign@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, status, goal, deadline)
  values ('10000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000a8', 'student-exam', 1, 'draft', '{"deadline": "2027-03-01"}', '2027-03-01');
insert into public.schedule_windows (id, contract_id, user_id, weekday, start_time, end_time)
  values ('20000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000a8', 1, '20:00', '22:00');
insert into public.roadmap_weeks (contract_id, user_id, week_index, objectives, model, prompt_version)
  values ('10000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000a8', 0, '{"title": "a"}', 'm', 'roadmap@2');

insert into public.assessments (contract_id, user_id, kind, items, started_at, result)
  values ('10000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000a8', 'placement', '{}', now(), '{"level": "beginner"}');

select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: nothing to sign without a blocklist');
select ok(public.save_blocklist('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', 'blacklist', '{social}', '{}', '{}'), 'ONB-14: a draft stores its blocklist');
select ok(public.save_blocklist('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', 'whitelist', '{video}', '{9gag.com}', '{github.com}'), 'saving again works');
select results_eq(
  $$ select presets::text, custom_domains::text, whitelist::text from public.blocklists where contract_id = '10000000-0000-0000-0000-0000000000a8' $$,
  $$ values ('{video}', '{9gag.com}', '{github.com}') $$, 'ONB-14: saving again replaces the lists');
select ok(not public.save_blocklist('00000000-0000-0000-0000-0000000000b8', '10000000-0000-0000-0000-0000000000a8', 'blacklist', '{social}', '{}', '{}'),
  'another user cannot touch the draft');

select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-04-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: refused when the deadline changed meanwhile');
select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": [], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: refused when the schedule changed meanwhile');
select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "blacklist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: refused when the block mode changed meanwhile');
select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["news"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: refused when the blocklist changed meanwhile');
select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000b8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'another user cannot sign');
savepoint placement;
update public.assessments set result = '{"level": "advanced"}' where contract_id = '10000000-0000-0000-0000-0000000000a8';
select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: refused when the placement has another level');
delete from public.assessments where contract_id = '10000000-0000-0000-0000-0000000000a8';
select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: refused when another tab removed the placement');
rollback to savepoint placement;
savepoint derived;
select ok(public.save_roadmap('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '[{"title": "x"}, {"title": "y"}]', 'm2', 'roadmap@3'), 'ONB-05: a draft replaces its roadmap');
select ok(public.save_roadmap('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '[{"title": "z"}]', 'm3', 'roadmap@3'), 'ONB-05: also with a shorter one');
select results_eq(
  $$ select week_index, objectives ->> 'title', model from public.roadmap_weeks where contract_id = '10000000-0000-0000-0000-0000000000a8' $$,
  $$ values (0, 'z', 'm3') $$, 'ONB-05: nothing of the old roadmap is left');
select ok(public.clear_derived('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', false), 'ONB-07: clearing the placement alone');
select is((select count(*) from public.roadmap_weeks where contract_id = '10000000-0000-0000-0000-0000000000a8'), 1::bigint, 'ONB-07: keeps the roadmap');
select ok(public.clear_derived('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', true), 'ONB-07: clearing both');
select is((select count(*) from public.roadmap_weeks where contract_id = '10000000-0000-0000-0000-0000000000a8'), 0::bigint, 'ONB-07: removes the roadmap');
select is((select count(*) from public.assessments where contract_id = '10000000-0000-0000-0000-0000000000a8'), 0::bigint, 'ONB-07: and the placement');
rollback to savepoint derived;
savepoint cleared;
delete from public.roadmap_weeks where contract_id = '10000000-0000-0000-0000-0000000000a8';
select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: refused when another tab cleared the roadmap');
rollback to savepoint cleared;
select is((select status::text from public.contracts where id = '10000000-0000-0000-0000-0000000000a8'), 'draft', 'a refused signing leaves the draft');

select ok(public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: signing works');
select results_eq(
  $$ select status::text, level, commitment_sentence, tasks_per_hour::text, budget_min, block_mode::text, signed_at = '2027-01-03T03:00:00Z' from public.contracts where id = '10000000-0000-0000-0000-0000000000a8' $$,
  $$ values ('active', 'beginner', 's', '1.5', 60, 'whitelist', true) $$, 'ONB-17: the contract is active and complete');
select results_eq(
  $$ select week_index, objectives ->> 'title', model from public.roadmap_weeks where contract_id = '10000000-0000-0000-0000-0000000000a8' order by week_index $$,
  $$ values (0, 'a', 'm'), (1, 'a', 'm'), (2, 'b', 'm') $$, 'ONB-17: the roadmap fits the weeks left');
select results_eq(
  $$ select date::text, tz, quota, quota_ref, windows::text, planned_at is null, plan_after = '2027-01-03T03:00:00Z' from public.day_plans where contract_id = '10000000-0000-0000-0000-0000000000a8' $$,
  $$ values ('2027-01-04', 'Asia/Ho_Chi_Minh', 3, 3, '[{"id": "w"}]', true, true) $$, 'PLAN-02: tomorrow has a plan row');
select ok(not public.sign_contract('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '{"deadline": "2027-03-01", "windowIds": ["20000000-0000-0000-0000-0000000000a8"], "blockMode": "whitelist", "presets": ["video"], "custom": ["9gag.com"], "whitelist": ["github.com"]}',
  '{"signedAt": "2027-01-03T03:00:00Z", "level": "beginner", "sentence": "s", "tasksPerHour": 1.5, "budgetMin": 60}',
  '[{"title": "a"}, {"title": "a"}, {"title": "b"}]',
  '{"date": "2027-01-04", "tz": "Asia/Ho_Chi_Minh", "startsAt": "2027-01-03T17:00:00Z", "endsAt": "2027-01-04T17:00:00Z", "windows": [{"id": "w"}], "quota": 3, "quotaRef": 3, "planAfter": "2027-01-03T03:00:00Z"}'), 'ONB-17: signing twice does nothing');
select ok(not public.save_blocklist('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', 'blacklist', '{social}', '{}', '{}'), 'a signed contract keeps its blocklist');

-- A slow request that started before signing must not damage the contract.
select ok(not public.clear_derived('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', true), 'ONB-07: a signed contract is not cleared');
select ok(not public.save_roadmap('00000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a8', '[{"title": "z"}]', 'm3', 'roadmap@3'), 'nor does it get another roadmap');
select is((select count(*) from public.roadmap_weeks where contract_id = '10000000-0000-0000-0000-0000000000a8'), 3::bigint, 'the roadmap is untouched');
select is((select count(*) from public.assessments where contract_id = '10000000-0000-0000-0000-0000000000a8'), 1::bigint, 'and so is the placement');

select is(has_function_privilege(r, f, 'execute'), r = 'service_role', f || ' for ' || r)
from unnest(array['anon', 'authenticated', 'service_role']) as r,
  unnest(array['public.save_blocklist(uuid, uuid, public.block_mode, text[], text[], text[])',
               'public.clear_derived(uuid, uuid, boolean)',
               'public.save_roadmap(uuid, uuid, jsonb, text, text)',
               'public.sign_contract(uuid, uuid, jsonb, jsonb, jsonb, jsonb)']) as f;

select * from finish();
rollback;
