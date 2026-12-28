-- Starting, handing in and grading (M9): load_work, save_work, due_grading.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'one@test.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'two@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
    commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at) values
  ('10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', 'student-exam', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist', 'active', '2039-12-30T03:00Z'),
  ('10000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d2', 'student-exam', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist', 'terminated', '2039-12-30T03:00Z');
insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, windows, quota, quota_ref, planned_at, settled_at)
  select '10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', d, 'Asia/Ho_Chi_Minh',
    d - interval '7 hours', d + interval '17 hours', '[]', 2, 2, d - interval '6 hours',
    case when d < '2040-01-08' then d + interval '17 hours' end
  from generate_series('2040-01-01'::timestamptz, '2040-01-08'::timestamptz, interval '1 day') d;
insert into public.tasks (id, contract_id, user_id, date, task_type, candidate_id, title, timebox_min, verify, status, is_debt, debt_since, created_at) values
  ('30000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', '2040-01-08', 'exam_explain', 'a:1', 'today', 30, '[{"type": "quiz"}]', 'scheduled', false, null, '2040-01-07T18:00Z'),
  ('30000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', '2040-01-02', 'exam_explain', 'a:2', 'old debt', 30, '[]', 'scheduled', true, '2040-01-02', '2040-01-01T18:00Z'),
  ('30000000-0000-0000-0000-0000000000d3', '10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', '2040-01-01', 'exam_explain', 'a:3', 'long done', 30, '[]', 'passed', false, null, '2039-12-31T18:00Z'),
  ('30000000-0000-0000-0000-0000000000d4', '10000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d2', '2040-01-08', 'exam_explain', 'a:4', 'ended contract', 30, '[]', 'scheduled', false, null, '2040-01-07T18:00Z'),
  ('30000000-0000-0000-0000-0000000000d5', '10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', '2040-01-03', 'exam_explain', 'a:5', 'old debt paid today', 30, '[]', 'passed', true, '2040-01-03', '2040-01-02T18:00Z'),
  ('30000000-0000-0000-0000-0000000000d6', '10000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000d1', '2040-01-03', 'exam_explain', 'a:6', 'old debt paid long ago', 30, '[]', 'passed', true, '2040-01-03', '2040-01-02T18:00Z');
insert into public.submissions (task_id, user_id, attempt_no, submitted_at, verdict, verdict_at) values
  ('30000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-0000000000d1', 1, '2040-01-08T12:00Z', 'pass', '2040-01-08T12:05Z'),
  ('30000000-0000-0000-0000-0000000000d6', '00000000-0000-0000-0000-0000000000d1', 1, '2040-01-04T12:00Z', 'pass', '2040-01-04T12:05Z');
-- The ended contract has work that was never graded.
insert into public.submissions (task_id, user_id, attempt_no, submitted_at, grade_after) values
  ('30000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000d2', 1, '2040-01-08T12:00Z', '2040-01-08T12:00Z');

-- Loading.
select is(public.load_work('00000000-0000-0000-0000-0000000000d2'), null, 'EXIT-01: an ended contract has no work');
select results_eq($$ select t ->> 'title' from jsonb_array_elements(public.load_work('00000000-0000-0000-0000-0000000000d1') -> 'tasks') t order by 1 $$,
  $$ values ('old debt'), ('old debt paid today'), ('today') $$, 'APL-06: loads the open day, every open debt and what was decided lately, not what is long done');
select results_eq($$ select d ->> 'date' from jsonb_array_elements(public.load_work('00000000-0000-0000-0000-0000000000d1') -> 'days') d order by 1 $$,
  $$ values ('2040-01-02'), ('2040-01-03'), ('2040-01-06'), ('2040-01-07'), ('2040-01-08') $$, 'the last days and the days of the loaded tasks');

-- Saving: start, then hand in.
create function pg_temp.save(p_revision integer, p_patch jsonb) returns boolean language sql as $$
  select public.save_work('10000000-0000-0000-0000-0000000000d1', p_revision, '{"tasks": [], "newTasks": [], "sessions": [], "submissions": [], "ledger": [], "appeals": []}'::jsonb || p_patch)
$$;
create function pg_temp.task(p_status text, p_attempts integer) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('id', '30000000-0000-0000-0000-0000000000d1', 'status', p_status, 'isDebt', false,
    'debtSince', null, 'cancelReason', null, 'attempts', p_attempts, 'quizVersion', 1, 'passedAt', null,
    'startedAt', '2040-01-08T13:00:00Z', 'sessionCode', 'K7PQ'))
$$;
select is(pg_temp.save(5, '{}'), false, 'a stale revision is refused');
select is(pg_temp.save(0, jsonb_build_object('tasks', pg_temp.task('active', 0),
  'sessions', '[{"taskId": "30000000-0000-0000-0000-0000000000d1", "startedAt": "2040-01-08T13:00:00Z", "endedAt": null, "violationCount": 0, "overtimeAt": null}]'::jsonb)), true, 'a start is stored');
select results_eq($$ select status::text, started_at, session_code, quiz_version from public.tasks where id = '30000000-0000-0000-0000-0000000000d1' $$,
  $$ values ('active', '2040-01-08T13:00Z'::timestamptz, 'K7PQ', 1) $$, 'VER-04: with its code and first start');
select is((select revision from public.contracts where id = '10000000-0000-0000-0000-0000000000d1'), 1, 'every write is a new revision');
-- SIG-04: off-task visits are stored with the count of the session, all or nothing.
create function pg_temp.visit(p_id text, p_count integer, p_session uuid) returns jsonb language sql as $$
  select jsonb_build_object('sessions', jsonb_build_array(jsonb_build_object('id', (select id from public.sessions where task_id = '30000000-0000-0000-0000-0000000000d1'),
      'taskId', '30000000-0000-0000-0000-0000000000d1', 'startedAt', '2040-01-08T13:00:00Z', 'endedAt', null, 'violationCount', p_count, 'overtimeAt', null)),
    'violations', jsonb_build_array(jsonb_build_object('id', p_id, 'sessionId', p_session, 'domain', 'youtube.com', 'at', '2040-01-08T13:05:00Z')))
$$;
create function pg_temp.session() returns uuid language sql as $$ select id from public.sessions where task_id = '30000000-0000-0000-0000-0000000000d1' $$;
insert into public.sessions (id, task_id, user_id, started_at, ended_at) values
  ('50000000-0000-0000-0000-0000000000d2', '30000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000d2', '2040-01-08T12:00Z', '2040-01-08T12:30Z');
select throws_ok($$ select pg_temp.save(1, pg_temp.visit('60000000-0000-0000-0000-0000000000d1', 1, '50000000-0000-0000-0000-0000000000d2')) $$,
  '23503', null, 'SIG-04: never on the session of someone else');
select is((select violation_count from public.sessions where id = pg_temp.session()), 0, 'SIG-04: and then nothing is stored');
select is(pg_temp.save(1, pg_temp.visit('60000000-0000-0000-0000-0000000000d1', 1, pg_temp.session())), true, 'SIG-04: a visit is stored');
select results_eq($$ select v.kind::text, v.domain, v.at, v.user_id, s.violation_count from public.violations v join public.sessions s on s.id = v.session_id
    where v.id = '60000000-0000-0000-0000-0000000000d1' $$,
  $$ values ('off_task', 'youtube.com', '2040-01-08T13:05Z'::timestamptz, '00000000-0000-0000-0000-0000000000d1'::uuid, 1) $$, 'SIG-04: with the count of its session');
select is(pg_temp.save(2, jsonb_build_object('tasks', pg_temp.task('submitted', 1),
  'sessions', jsonb_build_array(jsonb_build_object('id', (select id from public.sessions where task_id = '30000000-0000-0000-0000-0000000000d1'),
    'taskId', '30000000-0000-0000-0000-0000000000d1', 'startedAt', '2040-01-08T13:00:00Z', 'endedAt', '2040-01-08T13:20:00Z', 'violationCount', 1, 'overtimeAt', null)),
  'submissions', '[{"taskId": "30000000-0000-0000-0000-0000000000d1", "attemptNo": 1, "submittedAt": "2040-01-08T13:20:00Z", "verdict": null, "verdictAt": null, "verifier": null,
     "work": {"kind": "exam_explain", "payload": {"text": "x"}, "storagePath": null, "verify": [{"type": "quiz"}], "results": {}}}]'::jsonb)), true, 'handing in is stored');
select results_eq($$ select s.attempt_no, s.payload ->> 'text', s.verify::text, s.grade_after, x.ended_at, x.violation_count
    from public.submissions s join public.sessions x on x.task_id = s.task_id $$ || $$ where s.task_id = '30000000-0000-0000-0000-0000000000d1' $$,
  $$ values (1, 'x', '[{"type": "quiz"}]', '2040-01-08T13:20Z'::timestamptz, '2040-01-08T13:20Z'::timestamptz, 1) $$, 'the submission waits for grading, the session is closed');

-- What the cron has to finish.
create function pg_temp.due(p_now timestamptz) returns setof text language sql as $$
  select d.kind || ' ' || d.attempt_no from public.due_grading(p_now, p_now - interval '1 minute', p_now - interval '10 minutes', 1000) d
  where d.task_id = '30000000-0000-0000-0000-0000000000d1' and d.user_id = '00000000-0000-0000-0000-0000000000d1'
$$;
select is_empty($$ select pg_temp.due('2040-01-08T13:20:30Z') $$, 'a fresh submission is left to the open page');
select results_eq($$ select pg_temp.due('2040-01-08T13:21Z') $$, $$ values ('submission 1') $$, 'then the cron takes it');
select is_empty($$ select 1 from public.due_grading('2040-01-08T14:00Z', '2040-01-08T14:00Z', '2040-01-08T14:00Z', 1000) where user_id = '00000000-0000-0000-0000-0000000000d2' $$,
  'EXIT-01: work of an ended contract is never due (CLAUDE.md rule 10)');
create function pg_temp.closing(p_now timestamptz) returns setof boolean language sql as $$
  select d.closing from public.due_grading(p_now, p_now, p_now - interval '10 minutes', 1000) d where d.task_id = '30000000-0000-0000-0000-0000000000d1'
$$;
select results_eq($$ select pg_temp.closing('2040-01-08T13:31Z') $$, $$ values (false) $$, 'VER-08: never tried by the cron, so it is graded');
update public.submissions set grade_tries = 1 where task_id = '30000000-0000-0000-0000-0000000000d1';
select results_eq($$ select pg_temp.closing('2040-01-08T13:29Z') $$, $$ values (false) $$, 'VER-08: tried, but it is too early to give up');
select results_eq($$ select pg_temp.closing('2040-01-08T13:30Z') $$, $$ values (true) $$, 'VER-08: tried and ten minutes old: only to be closed');

-- A failing verdict with a variant, then an appeal that is won.
select is(pg_temp.save(3, jsonb_build_object('tasks', pg_temp.task('failed', 2),
  'submissions', '[{"taskId": "30000000-0000-0000-0000-0000000000d1", "attemptNo": 1, "submittedAt": "2040-01-08T13:20:00Z", "verdict": "fail", "verdictAt": "2040-01-08T13:22:00Z", "verifier": "ai_text", "grade": {"score": 40, "feedback": "f"}}]'::jsonb,
  'ledger', '[{"taskId": "30000000-0000-0000-0000-0000000000d1", "delta": 1, "reason": "failed", "at": "2040-01-08T13:22:00Z"}]'::jsonb,
  'newTasks', '[{"windowId": null, "taskType": "exam_explain", "candidateId": "a:5", "title": "variant", "why": "w", "instructions": ["i"], "timeboxMin": 30,
     "difficulty": null, "acceptance": ["a"], "verify": [{"type": "quiz"}], "allowedDomains": ["x.test"], "model": null, "promptVersion": null, "quiz": null,
     "date": "2040-01-08", "isDebt": true, "debtSince": "2040-01-08", "originTaskId": "30000000-0000-0000-0000-0000000000d1", "createdAt": "2040-01-08T13:22:00Z"}]'::jsonb)), true, 'a verdict is stored');
select results_eq($$ select verdict::text, verifier, score, feedback, grade_after from public.submissions where task_id = '30000000-0000-0000-0000-0000000000d1' $$,
  $$ values ('fail', 'ai_text', 40::numeric, 'f', null::timestamptz) $$, 'ATT-04: with the verifier that decided');
select results_eq($$ select title, is_debt, debt_since::text, user_id::text, status::text from public.tasks where origin_task_id = '30000000-0000-0000-0000-0000000000d1' $$,
  $$ values ('variant', true, '2040-01-08', '00000000-0000-0000-0000-0000000000d1', 'scheduled') $$, 'VER-12: the variant is a debt of the same user');
select is((select sum(delta) from public.debt_ledger where contract_id = '10000000-0000-0000-0000-0000000000d1'), 1::bigint, 'DEBT-08: the ledger has the new debt');
select is_empty($$ select pg_temp.due('2040-01-09T13:21Z') $$, 'nothing is due after the verdict');
select is(pg_temp.save(4, '{"appeals": [{"taskId": "30000000-0000-0000-0000-0000000000d1", "attemptNo": 1, "requestedAt": "2040-01-08T13:30:00Z", "result": null, "resolvedAt": null}]}'), true, 'an appeal is stored');
select results_eq($$ select pg_temp.due('2040-01-08T13:31Z') $$, $$ values ('appeal 1') $$, 'APL-08: an open appeal is due');
select is(jsonb_array_length(public.load_work('00000000-0000-0000-0000-0000000000d1') -> 'appeals'), 1, 'APL-02: and is loaded');
select is(pg_temp.save(5, jsonb_build_object('appeals', jsonb_build_array(jsonb_build_object('id', (select a.id from public.appeals a where a.user_id = '00000000-0000-0000-0000-0000000000d1'),
  'taskId', '30000000-0000-0000-0000-0000000000d1', 'attemptNo', 1, 'requestedAt', '2040-01-08T13:30:00Z', 'result', 'won', 'resolvedAt', '2040-01-08T13:32:00Z')))), true, 'its result is stored');
select results_eq($$ select result::text, resolved_at from public.appeals where user_id = '00000000-0000-0000-0000-0000000000d1' $$,
  $$ values ('won', '2040-01-08T13:32Z'::timestamptz) $$, 'APL-01: the appeal is won');
select is_empty($$ select pg_temp.due('2040-01-08T14:00Z') $$, 'and no longer due');

-- Rows of someone else.
select throws_ok($$ select pg_temp.save(6, '{"tasks": [{"id": "30000000-0000-0000-0000-0000000000d4", "status": "passed", "isDebt": false, "attempts": 1, "quizVersion": 1}]}') $$,
  'save_work: unknown task', 'a task of another contract is refused');
select throws_ok($$ select pg_temp.save(6, '{"submissions": [{"taskId": "30000000-0000-0000-0000-0000000000d4", "attemptNo": 1, "submittedAt": "2040-01-08T13:20:00Z", "work": {"payload": {}, "verify": [], "results": {}}}]}') $$,
  'save_work: unknown task', 'so is a submission for it');

-- Privileges and storage.
select function_privs_are('public', 'load_work', array['uuid'], r, '{}'::text[], r || ' cannot load work') from unnest(array['anon', 'authenticated']) r;
select function_privs_are('public', 'save_work', array['uuid', 'integer', 'jsonb'], r, '{}'::text[], r || ' cannot save work') from unnest(array['anon', 'authenticated']) r;
select function_privs_are('public', 'due_grading', array['timestamptz', 'timestamptz', 'timestamptz', 'integer'], r, '{}'::text[], r || ' cannot see due grading') from unnest(array['anon', 'authenticated']) r;
select table_privs_are('public', 'quizzes', 'authenticated', '{}'::text[], 'quiz answers stay unreadable (rule 6)');
select results_eq($$ select file_size_limit, allowed_mime_types, public from storage.buckets where id = 'submissions' $$,
  $$ values (307200::bigint, '{image/jpeg,image/png,image/webp}'::text[], false) $$, 'VER-04: photos only, at most 300 KB, private');

select column_privs_are('public', 'submissions', c, 'authenticated', '{}'::text[], 'VER-09: ' || c || ' of a submission is not readable') from unnest(array['results', 'payload']) c;
select column_privs_are('public', 'submissions', 'verdict', 'authenticated', array['SELECT'], 'the verdict is');
select is(public.save_work('10000000-0000-0000-0000-0000000000d2', 0, '{"tasks": [], "newTasks": [], "sessions": [], "submissions": [], "ledger": [], "appeals": []}'), false,
  'EXIT-01: an ended contract takes no writes (CLAUDE.md rule 10)');

select * from finish();
rollback;
