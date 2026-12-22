-- The development seed is consistent with the rules (M4 Task 6).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is((select count(*)::int from auth.users where email like '%@uncooked.local'), 2, 'two dev users');
select is((select count(*)::int from public.contracts where status = 'active' and user_id in
  (select id from auth.users where email like '%@uncooked.local')), 2, 'each dev user has an active contract');

-- DEBT-08: ledger balance equals open debt tasks, per user.
select is(
  (select coalesce(sum(delta), 0)::int from public.debt_ledger where user_id = u.id),
  (select count(*)::int from public.tasks where user_id = u.id and is_debt
     and status not in ('passed', 'failed', 'cancelled')),
  u.email || ': ledger balance equals open debts (DEBT-08)')
from auth.users u where u.email like '%@uncooked.local';

select * from finish();
rollback;
