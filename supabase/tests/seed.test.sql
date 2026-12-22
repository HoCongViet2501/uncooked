-- The development seed is consistent with the rules (M4 Task 6).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is((select count(*)::int from auth.users where email in ('a@uncooked.local', 'b@uncooked.local')), 2, 'two dev users');
select is((select count(*)::int from public.contracts where status = 'active' and user_id in
  (select id from auth.users where email in ('a@uncooked.local', 'b@uncooked.local'))), 2, 'each dev user has an active contract');

-- DEBT-08: ledger balance equals open debt tasks, per user.
select is(
  (select coalesce(sum(delta), 0)::int from public.debt_ledger where user_id = u.id),
  (select count(*)::int from public.tasks where user_id = u.id and is_debt
     and status not in ('passed', 'failed', 'cancelled')),
  u.email || ': ledger balance equals open debts (DEBT-08)')
from auth.users u where u.email in ('a@uncooked.local', 'b@uncooked.local');

-- Day snapshots follow the schedule (QUOTA-01, QUOTA-06, QUOTA-08).
select is(dp.quota, (select count(*)::int from public.schedule_windows sw
            where sw.contract_id = dp.contract_id and sw.weekday = extract(isodow from dp.date)),
  dp.date || ': quota follows the windows of that weekday')
from public.day_plans dp join auth.users u on u.id = dp.user_id where u.email = 'a@uncooked.local';
select is(jsonb_array_length(dp.windows), dp.quota, dp.date || ': one snapshot window per task (1h × 1.5/h)')
from public.day_plans dp join auth.users u on u.id = dp.user_id where u.email = 'a@uncooked.local';
select is((select distinct quota_ref from public.day_plans dp join auth.users u on u.id = dp.user_id
           where u.email in ('a@uncooked.local', 'b@uncooked.local')), 1, 'quotaRef = max(1, ceil(5/7)) = 1');

select * from finish();
rollback;
