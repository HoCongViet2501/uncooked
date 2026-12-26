-- Starting, handing in, grading, quizzes and appeals (M9, rules-spec §20). As in the task engine,
-- rules stay in packages/core: these functions load one snapshot and store what core computed.

alter table public.submissions
  -- The verifiers of this submission; without LeetCode they differ from the task's (VER-10).
  add column verify jsonb not null default '[]',
  -- {verifier: {result, score, feedback, model}}. The quiz keeps its result in quizzes.
  add column results jsonb not null default '{}',
  -- When someone may work on it next; a run that grades it moves this forward. Null once decided.
  add column grade_after timestamptz,
  -- Runs of the cron that called the AI for it. A run that dies stores nothing else (VER-08).
  add column grade_tries integer not null default 0;
create index submissions_grading on public.submissions (grade_after) where verdict is null;

-- What the graders found stays on the server until there is a verdict (VER-09).
revoke select on public.submissions from authenticated;
grant select (id, task_id, user_id, attempt_no, submitted_at, kind, storage_path, score, feedback,
  verdict, verdict_at, verifier) on public.submissions to authenticated;

-- Until then nobody else may call an outside service for this task (VER-14).
alter table public.tasks add column work_after timestamptz;

alter table public.appeals add column retry_after timestamptz;
update public.appeals set retry_after = requested_at where result is null;

alter table public.quizzes
  add column responses jsonb not null default '[]',
  add column question_started_at timestamptz,
  -- Counts the writes, so two tabs cannot both answer a question (VER-06).
  add column revision integer not null default 0,
  add column model text,
  add column prompt_version text;

-- GRADING.IMAGE_MAX_BYTES and IMAGE_TYPES (VER-04).
update storage.buckets
  set file_size_limit = 307200, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  where id = 'submissions';

-- The active contract of a user with everything the work rules read: the open day, open debts,
-- submissions and appeals without a result, recent sessions. Null without an open day.
create function public.load_work(p_user_id uuid) returns jsonb
language sql
stable
set search_path = ''
as $$
  with contract as (
    select c.* from public.contracts c where c.user_id = p_user_id and c.status = 'active' limit 1
  ), open_day as (
    select d.* from public.day_plans d join contract c on c.id = d.contract_id
    where d.settled_at is null order by d.date limit 1
  ), loaded as (
    select t.* from public.tasks t join contract c on c.id = t.contract_id
    where t.date >= (select o.date - 1 from open_day o)
      or t.status not in ('passed', 'failed', 'cancelled')
      or exists (select 1 from public.submissions s left join public.appeals a on a.submission_id = s.id
        where s.task_id = t.id and (s.verdict is null or (a.id is not null and a.result is null)
          -- An old debt decided lately: the page shows it, and it can be appealed (APL-06).
          or s.verdict_at >= (select o.starts_at - interval '1 day' from open_day o)))
  )
  select public.contract_json((select c from public.contracts c where c.id = k.id)) || jsonb_build_object(
    'restDays', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'date', r.date, 'kind', r.kind,
        'status', r.status, 'requestedAt', r.requested_at)), '[]')
      from public.rest_days r where r.contract_id = k.id and r.date >= o.date),
    'days', (select jsonb_agg(public.day_json(d) order by d.date) from public.day_plans d
      where d.contract_id = k.id and (d.date >= o.date - 2 or d.date in (select l.date from loaded l))),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'date', t.date, 'status', t.status,
        'isDebt', t.is_debt, 'debtSince', t.debt_since, 'originTaskId', t.origin_task_id,
        'cancelReason', t.cancel_reason, 'attempts', t.attempts, 'createdAt', t.created_at,
        'passedAt', t.passed_at, 'allowedDomains', t.allowed_domains, 'timeboxMin', t.timebox_min,
        'quizVersion', t.quiz_version, 'taskType', t.task_type, 'candidateId', t.candidate_id, 'title', t.title,
        'instructions', t.instructions, 'acceptance', t.acceptance, 'verify', t.verify,
        'startedAt', t.started_at, 'sessionCode', t.session_code,
        'submissions', (select coalesce(jsonb_agg(jsonb_build_object('attemptNo', s.attempt_no,
            'submittedAt', s.submitted_at, 'verdict', s.verdict, 'verdictAt', s.verdict_at,
            'verifier', s.verifier) order by s.attempt_no), '[]')
          from public.submissions s where s.task_id = t.id)) order by t.created_at), '[]')
      from loaded t),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'taskId', x.task_id,
        'startedAt', x.started_at, 'endedAt', x.ended_at, 'violationCount', x.violation_count,
        'overtimeAt', x.overtime_at) order by x.started_at), '[]')
      from public.sessions x join public.tasks t on t.id = x.task_id
      -- APL-04 asks whether any session began after a verdict, so old debts count too.
      where t.contract_id = k.id and (x.ended_at is null or x.started_at >= o.starts_at - interval '2 days')),
    -- The limit is per user (APL-02), so appeals of an earlier contract count.
    'appeals', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'taskId', s.task_id,
        'attemptNo', s.attempt_no, 'requestedAt', a.requested_at, 'result', a.result,
        'resolvedAt', a.resolved_at)), '[]')
      from public.appeals a join public.submissions s on s.id = a.submission_id
      where a.user_id = p_user_id and (a.result is null or a.requested_at > o.starts_at - interval '14 days')))
  from contract k cross join open_day o;
$$;

-- Stores what a start, a submission, a verdict or an appeal changed, all or nothing. False if the
-- contract changed since it was loaded. p_patch: {tasks, newTasks, sessions, submissions, ledger,
-- appeals}; rows without an id are new, except submissions, which go by task and attempt.
create function public.save_work(p_contract_id uuid, p_revision integer, p_patch jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
  v_count integer;
begin
  select user_id into v_user from public.contracts
    where id = p_contract_id and status = 'active' and revision = p_revision
    for update;
  if not found then
    return false;
  end if;

  update public.tasks t
    set status = x.status, is_debt = x."isDebt", debt_since = x."debtSince", cancel_reason = x."cancelReason",
        attempts = x.attempts, quiz_version = x."quizVersion", passed_at = x."passedAt",
        started_at = x."startedAt", session_code = x."sessionCode"
    from jsonb_to_recordset(p_patch -> 'tasks') as x(id uuid, status public.task_status, "isDebt" boolean,
      "debtSince" date, "cancelReason" public.cancel_reason, attempts integer, "quizVersion" integer,
      "passedAt" timestamptz, "startedAt" timestamptz, "sessionCode" text)
    where t.id = x.id and t.contract_id = p_contract_id;
  get diagnostics v_count = row_count;
  if v_count <> jsonb_array_length(p_patch -> 'tasks') or exists (
    select 1 from jsonb_array_elements((p_patch -> 'sessions') || (p_patch -> 'submissions') || (p_patch -> 'appeals') || (p_patch -> 'newTasks')) as r(x)
    where not exists (select 1 from public.tasks t where t.contract_id = p_contract_id
      and t.id = coalesce(r.x ->> 'taskId', r.x ->> 'originTaskId')::uuid)
  ) then
    raise exception 'save_work: unknown task';
  end if;

  insert into public.tasks (contract_id, user_id, date, window_id, task_type, candidate_id, title, why,
      instructions, timebox_min, difficulty, acceptance, verify, allowed_domains, model, prompt_version,
      created_at, is_debt, debt_since, origin_task_id)
    select p_contract_id, v_user, x.date, x."windowId", x."taskType", x."candidateId", x.title, x.why,
      x.instructions, x."timeboxMin", x.difficulty, x.acceptance, x.verify, x."allowedDomains", x.model,
      x."promptVersion", x."createdAt", x."isDebt", x."debtSince", x."originTaskId"
    from jsonb_to_recordset(p_patch -> 'newTasks') as x(date date, "windowId" uuid, "taskType" text,
      "candidateId" text, title text, why text, instructions jsonb, "timeboxMin" integer,
      difficulty public.difficulty, acceptance jsonb, verify jsonb, "allowedDomains" text[], model text,
      "promptVersion" text, "createdAt" timestamptz, "isDebt" boolean, "debtSince" date, "originTaskId" uuid);

  update public.sessions s
    set ended_at = x."endedAt", violation_count = x."violationCount", overtime_at = x."overtimeAt"
    from jsonb_to_recordset(p_patch -> 'sessions') as x(id uuid, "endedAt" timestamptz,
      "violationCount" integer, "overtimeAt" timestamptz)
    where s.id = x.id and s.user_id = v_user;
  insert into public.sessions (task_id, user_id, started_at)
    select x."taskId", v_user, x."startedAt"
    from jsonb_to_recordset(p_patch -> 'sessions') as x(id uuid, "taskId" uuid, "startedAt" timestamptz)
    where x.id is null;

  insert into public.submissions (task_id, user_id, attempt_no, submitted_at, kind, payload, storage_path,
      verify, results, grade_after)
    select x."taskId", v_user, x."attemptNo", x."submittedAt", x.work ->> 'kind', x.work -> 'payload',
      x.work ->> 'storagePath', x.work -> 'verify', x.work -> 'results', x."submittedAt"
    from jsonb_to_recordset(p_patch -> 'submissions') as x("taskId" uuid, "attemptNo" integer,
      "submittedAt" timestamptz, work jsonb)
    where x.work is not null;
  update public.submissions s
    set verdict = x.verdict, verdict_at = x."verdictAt", verifier = x.verifier, grade_after = null,
        score = coalesce((x.grade ->> 'score')::numeric, s.score),
        feedback = coalesce(x.grade ->> 'feedback', s.feedback)
    from jsonb_to_recordset(p_patch -> 'submissions') as x("taskId" uuid, "attemptNo" integer,
      verdict public.verdict, "verdictAt" timestamptz, verifier text, work jsonb, grade jsonb)
    where s.task_id = x."taskId" and s.attempt_no = x."attemptNo" and x.work is null and x.verdict is not null;

  insert into public.debt_ledger (contract_id, user_id, task_id, delta, reason, at)
    select p_contract_id, v_user, x."taskId", x.delta, x.reason, x.at
    from jsonb_to_recordset(p_patch -> 'ledger') as x("taskId" uuid, delta integer,
      reason public.ledger_reason, at timestamptz);

  insert into public.appeals (user_id, submission_id, requested_at, retry_after)
    select v_user, s.id, x."requestedAt", x."requestedAt"
    from jsonb_to_recordset(p_patch -> 'appeals') as x(id uuid, "taskId" uuid, "attemptNo" integer, "requestedAt" timestamptz)
    join public.submissions s on s.task_id = x."taskId" and s.attempt_no = x."attemptNo"
    where x.id is null;
  update public.appeals a
    set result = x.result, resolved_at = x."resolvedAt", retry_after = null
    from jsonb_to_recordset(p_patch -> 'appeals') as x(id uuid, result public.appeal_result, "resolvedAt" timestamptz)
    where a.id = x.id and a.user_id = v_user and x.result is not null;

  update public.contracts set revision = revision + 1 where id = p_contract_id;
  return true;
end
$$;

-- Submissions and appeals without a result that nobody is working on. Fresh submissions
-- (after p_fresh) are left to the page that is still open. `closing` ones come first: tried before
-- and handed in by p_overdue, they are decided without the AI (VER-08).
create function public.due_grading(p_now timestamptz, p_fresh timestamptz, p_overdue timestamptz, p_limit integer)
returns table (user_id uuid, task_id uuid, attempt_no integer, kind text, closing boolean)
language sql
stable
set search_path = ''
as $$
  select x.user_id, x.task_id, x.attempt_no, x.kind, x.closing from (
    select s.user_id, s.task_id, s.attempt_no, 'submission' as kind, s.grade_after as due_at, t.contract_id,
      s.grade_tries > 0 and s.submitted_at <= p_overdue as closing
    from public.submissions s join public.tasks t on t.id = s.task_id
    where s.verdict is null and s.grade_after <= p_now and s.submitted_at <= p_fresh
    union all
    select s.user_id, s.task_id, s.attempt_no, 'appeal', a.retry_after, t.contract_id, false
    from public.appeals a join public.submissions s on s.id = a.submission_id join public.tasks t on t.id = s.task_id
    where a.result is null and a.retry_after <= p_now
  ) x join public.contracts c on c.id = x.contract_id and c.status = 'active'
  order by x.closing desc, x.due_at
  limit p_limit;
$$;

revoke all on function public.load_work(uuid) from public, anon, authenticated;
revoke all on function public.save_work(uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.due_grading(timestamptz, timestamptz, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.load_work(uuid) to service_role;
grant execute on function public.save_work(uuid, integer, jsonb) to service_role;
grant execute on function public.due_grading(timestamptz, timestamptz, timestamptz, integer) to service_role;
