-- Task, submission, session, violation, ledger and appeal tables (M4 Task 3).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select has_table('public', t, t || ' exists')
from unnest(array['tasks', 'quizzes', 'submissions', 'sessions', 'violations', 'debt_ledger', 'appeals']) as t;
select has_column('public', 'tasks', c, 'tasks.' || c)
from unnest(array['allowed_domains', 'quiz_version', 'debt_since', 'cancel_reason', 'created_at',
                  'origin_task_id', 'is_debt', 'attempts']) as c;
select has_column('public', 'sessions', 'overtime_at', 'sessions.overtime_at');
select enum_has_labels('public', 'task_status',
  array['scheduled', 'active', 'submitted', 'passed', 'failed', 'cancelled'], 'task statuses (rules-spec §0)');
select enum_has_labels('public', 'ledger_reason',
  array['unfinished', 'failed', 'paid', 'bankrupt', 'appeal'], 'ledger reasons');
select enum_has_labels('public', 'cancel_reason', array['sick', 'bankrupt', 'appeal'], 'cancel reasons');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
  commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a',
        'dev-leetcode', 1, '{}', '2027-03-31', 'x', 1.5, 60, 'blacklist', 'active', now());
insert into public.tasks (id, contract_id, user_id, date, task_type, title, timebox_min)
values ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a',
        '00000000-0000-0000-0000-00000000000a', '2026-12-07', 'lc_solve', 'Two Sum II', 35);

select throws_ok($$
  insert into public.tasks (contract_id, user_id, date, task_type, title, is_debt, timebox_min)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a',
          '2026-12-07', 'lc_solve', 'x', true, 35) $$,
  '23514', null, 'a debt task needs debt_since');
select throws_ok($$
  insert into public.tasks (contract_id, user_id, date, task_type, title, timebox_min)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b',
          '2026-12-07', 'lc_solve', 'x', 35) $$,
  '23503', null, 'a task belongs to the contract owner');

-- Submissions: one per (task, attempt).
insert into public.submissions (id, task_id, user_id, attempt_no, submitted_at)
values ('30000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a',
        '00000000-0000-0000-0000-00000000000a', 1, now());
select throws_ok($$
  insert into public.submissions (task_id, user_id, attempt_no, submitted_at)
  values ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 1, now()) $$,
  '23505', null, 'one submission per (task, attempt_no)');

-- Appeals: one per submission.
insert into public.appeals (user_id, submission_id, requested_at)
values ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', now());
select throws_ok($$
  insert into public.appeals (user_id, submission_id, requested_at)
  values ('00000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', now()) $$,
  '23505', null, 'one appeal per submission');

-- Violations: late_start once per window; heartbeat_gap once per gap; off_task repeats.
insert into public.violations (user_id, kind, window_date, window_id, at)
values ('00000000-0000-0000-0000-00000000000a', 'late_start', '2026-12-07',
        '40000000-0000-0000-0000-00000000000a', now());
select throws_ok($$
  insert into public.violations (user_id, kind, window_date, window_id, at)
  values ('00000000-0000-0000-0000-00000000000a', 'late_start', '2026-12-07',
          '40000000-0000-0000-0000-00000000000a', now()) $$,
  '23505', null, 'late_start at most once per window (SESS-03)');
insert into public.violations (user_id, kind, gap_started_at, at)
values ('00000000-0000-0000-0000-00000000000a', 'heartbeat_gap', '2026-12-07T13:10Z', now());
select throws_ok($$
  insert into public.violations (user_id, kind, gap_started_at, at)
  values ('00000000-0000-0000-0000-00000000000a', 'heartbeat_gap', '2026-12-07T13:10Z', now()) $$,
  '23505', null, 'heartbeat_gap at most once per gap (HB-05)');
insert into public.sessions (id, task_id, user_id, started_at)
values ('50000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a',
        '00000000-0000-0000-0000-00000000000a', now());
select lives_ok($$
  insert into public.violations (user_id, session_id, kind, domain, at) values
    ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'off_task', 'reddit.com', now()),
    ('00000000-0000-0000-0000-00000000000a', '50000000-0000-0000-0000-00000000000a', 'off_task', 'reddit.com', now()) $$,
  'off_task violations repeat');
select throws_ok($$
  insert into public.violations (user_id, kind, at)
  values ('00000000-0000-0000-0000-00000000000a', 'late_start', now()) $$,
  '23514', null, 'late_start needs its window');

-- Ledger: deltas are ±1 with a known reason.
select throws_ok($$
  insert into public.debt_ledger (contract_id, user_id, delta, reason, at)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 0, 'paid', now()) $$,
  '23514', null, 'ledger delta is +1 or -1');
select lives_ok($$
  insert into public.debt_ledger (contract_id, user_id, task_id, delta, reason, at)
  values ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a',
          '20000000-0000-0000-0000-00000000000a', -1, 'appeal', now()) $$,
  'appeal is a ledger reason (APL-01)');

-- Quizzes: one per (task, version).
insert into public.quizzes (task_id, user_id, version, items)
values ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 1, '[]');
select throws_ok($$
  insert into public.quizzes (task_id, user_id, version, items)
  values ('20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 1, '[]') $$,
  '23505', null, 'one quiz per (task, version)');

select * from finish();
rollback;
