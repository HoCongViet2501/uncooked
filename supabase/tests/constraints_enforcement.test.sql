-- Enforcement, notification and onboarding tables (M4 Task 4).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select has_table('public', t, t || ' exists')
from unnest(array['unlocks', 'lockdowns', 'discipline_records', 'devices', 'usage_daily',
                  'notifications', 'weekly_reports', 'connections', 'materials', 'roadmap_weeks',
                  'assessments']) as t;
select has_column('public', 'unlocks', c, 'unlocks.' || c)
from unnest(array['requested_at', 'eligible_at', 'granted_at', 'expires_at']) as c;
select has_column('public', 'devices', 'uninstall_token_hash', 'devices store a token hash');
select hasnt_column('public', 'devices', 'uninstall_token', 'devices never store the raw token');
select has_column('public', 'notifications', 'dedupe_key', 'notifications.dedupe_key');
select enum_has_labels('public', 'discipline_kind',
  array['bankruptcy', 'emergency_unlock', 'abandoned', 'sick_day'], 'discipline kinds');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
  commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a',
        'dev-leetcode', 1, '{}', '2027-03-31', 'x', 1.5, 60, 'blacklist', 'abandoned', now());

-- One LAST_WARNING per contract (EXIT-06).
insert into public.notifications (user_id, contract_id, kind, channel)
values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'LAST_WARNING', 'email');
select throws_ok($$
  insert into public.notifications (user_id, contract_id, kind, channel)
  values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'LAST_WARNING', 'email') $$,
  '23505', null, 'at most one LAST_WARNING per contract');

-- Keyed due signals are written once; unkeyed ones may repeat.
insert into public.notifications (user_id, contract_id, kind, dedupe_key, channel)
values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'REMIND_START', '2026-12-07:w1', 'push');
select throws_ok($$
  insert into public.notifications (user_id, contract_id, kind, dedupe_key, channel)
  values ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'REMIND_START', '2026-12-07:w1', 'push') $$,
  '23505', null, 'one notification per (user, kind, dedupe_key)');
select lives_ok($$
  insert into public.notifications (user_id, contract_id, kind, channel) values
    ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'WEEKLY_REPORT', 'email'),
    ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'WEEKLY_REPORT', 'email') $$,
  'notifications without a dedupe key may repeat');

-- usage_daily: one row per user and day (ENF-12).
insert into public.usage_daily (user_id, date) values ('00000000-0000-0000-0000-00000000000a', '2026-12-07');
select throws_ok($$
  insert into public.usage_daily (user_id, date) values ('00000000-0000-0000-0000-00000000000a', '2026-12-07') $$,
  '23505', null, 'one usage row per user and day');

-- Lockdowns end after they start; unlocks have a consistent grant.
select throws_ok($$
  insert into public.lockdowns (user_id, kind, starts_at, ends_at)
  values ('00000000-0000-0000-0000-00000000000a', 'voluntary', '2026-12-07T10:00Z', '2026-12-07T10:00Z') $$,
  '23514', null, 'a lockdown has a positive length');
select throws_ok($$
  insert into public.unlocks (user_id, status, requested_at, eligible_at, granted_at)
  values ('00000000-0000-0000-0000-00000000000a', 'granted', now(), now(), now()) $$,
  '23514', null, 'a granted unlock has both granted_at and expires_at');

-- One connection per provider.
insert into public.connections (user_id, provider, external_username)
values ('00000000-0000-0000-0000-00000000000a', 'leetcode', 'someone');
select throws_ok($$
  insert into public.connections (user_id, provider, external_username)
  values ('00000000-0000-0000-0000-00000000000a', 'leetcode', 'other') $$,
  '23505', null, 'one connection per provider');

select * from finish();
rollback;
