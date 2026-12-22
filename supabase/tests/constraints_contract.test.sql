-- Contract and schedule tables: shape, checks, uniqueness and cascades (M4 Task 2).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select has_table('public', t, t || ' exists')
from unnest(array['profiles', 'contracts', 'schedule_windows', 'protected_blocks', 'blocklists',
                  'contract_changes', 'timezone_changes', 'day_plans', 'rest_days']) as t;
select has_column('public', 'contracts', c, 'contracts.' || c)
from unnest(array['deadline', 'commitment_sentence', 'block_mode', 'budget_min', 'status',
                  'last_warning_sent_at']) as c;
select has_column('public', 'contract_changes', 'ops', 'contract_changes.ops');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
  commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a',
        'dev-leetcode', 1, '{}', '2027-03-31', 'I keep my word', 1.5, 60, 'blacklist', 'active', now());

-- One active contract per user.
select throws_ok($$
  insert into public.contracts (user_id, playbook_slug, playbook_version, goal, deadline,
    commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
  values ('00000000-0000-0000-0000-00000000000a', 'dev-leetcode', 1, '{}', '2027-03-31',
          'x', 1, 60, 'blacklist', 'active', now()) $$, '23505', null, 'a user has at most one active contract');
select lives_ok($$
  insert into public.contracts (user_id, playbook_slug, playbook_version, goal, deadline,
    commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
  values ('00000000-0000-0000-0000-00000000000a', 'dev-leetcode', 1, '{}', '2027-03-31',
          'x', 1, 60, 'blacklist', 'terminated', now()) $$, 'inactive contracts are not limited');

-- Local times: HH:mm, 24:00 only as an end, start before end.
select lives_ok($$
  insert into public.schedule_windows (contract_id, user_id, weekday, start_time, end_time)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 1, '23:00', '24:00') $$,
  'a window may end at 24:00 (QUOTA-16)');
select throws_ok($$
  insert into public.schedule_windows (contract_id, user_id, weekday, start_time, end_time)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 1, '25:00', '26:00') $$,
  '23514', null, 'malformed times are rejected (QUOTA-17)');
select throws_ok($$
  insert into public.schedule_windows (contract_id, user_id, weekday, start_time, end_time)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 1, '24:00', '24:00') $$,
  '23514', null, '24:00 is not a start time');
select throws_ok($$
  insert into public.protected_blocks (contract_id, user_id, weekday, start_time, end_time)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 8, '08:00', '09:00') $$,
  '23514', null, 'weekday is 1..7');

-- A child row must belong to the contract's user.
select throws_ok($$
  insert into public.schedule_windows (contract_id, user_id, weekday, start_time, end_time)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 2, '20:00', '21:00') $$,
  '23503', null, 'user_id must match the contract owner');

-- day_plans: one row per (contract, date).
insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, quota, quota_ref)
values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', '2026-12-07',
        'Asia/Ho_Chi_Minh', '2026-12-06T17:00Z', '2026-12-07T17:00Z', 2, 2);
select throws_ok($$
  insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, quota, quota_ref)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', '2026-12-07',
          'Asia/Ho_Chi_Minh', '2026-12-06T17:00Z', '2026-12-07T17:00Z', 2, 2) $$,
  '23505', null, 'one day plan per contract and date');

-- rest_days: one approved rest day per date; cancelled ones do not count.
insert into public.rest_days (contract_id, user_id, date, kind, status, requested_at)
values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', '2026-12-20', 'planned', 'cancelled', now());
select lives_ok($$
  insert into public.rest_days (contract_id, user_id, date, kind, status, requested_at)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', '2026-12-20', 'planned', 'approved', now()) $$,
  'a cancelled rest day does not block a new one');
select throws_ok($$
  insert into public.rest_days (contract_id, user_id, date, kind, status, requested_at)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', '2026-12-20', 'sick', 'approved', now()) $$,
  '23505', null, 'one approved rest day per date');

-- Deleting the user deletes everything (plan §20).
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from public.contracts where user_id = '00000000-0000-0000-0000-00000000000a'), 0, 'contracts cascade');
select is((select count(*)::int from public.schedule_windows where user_id = '00000000-0000-0000-0000-00000000000a'), 0, 'windows cascade');
select is((select count(*)::int from public.day_plans where user_id = '00000000-0000-0000-0000-00000000000a'), 0, 'day plans cascade');

select * from finish();
rollback;
