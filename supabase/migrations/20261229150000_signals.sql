-- M12: heartbeats, off-task visits and the token for the uninstall page.

-- The same as before, and a second token that only the uninstall page takes (SIG-09).
drop function public.connect_device(uuid, uuid, text, integer, timestamptz);
create function public.connect_device(p_user_id uuid, p_device_id uuid, p_token_hash text, p_uninstall_hash text,
  p_max integer, p_now timestamptz)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- One connection of a user at a time, so that the limit holds.
  perform 1 from public.profiles where id = p_user_id for update;
  update public.devices
    set token_hash = p_token_hash, uninstall_token_hash = p_uninstall_hash, last_sync_at = p_now
    where id = p_device_id and user_id = p_user_id
    returning id into v_id;
  if v_id is null then
    insert into public.devices (user_id, token_hash, uninstall_token_hash, last_sync_at)
      values (p_user_id, p_token_hash, p_uninstall_hash, p_now)
      returning id into v_id;
    delete from public.devices d where d.user_id = p_user_id and d.id in (
      select x.id from public.devices x where x.user_id = p_user_id and x.id <> v_id
      order by coalesce(x.last_sync_at, x.created_at) desc, x.id offset greatest(p_max - 1, 0));
  end if;
  return v_id;
end
$$;

-- A browser synced: whose it is, and the latest heartbeat of any browser of that user before this
-- one (SIG-06). No row for a token that nobody has.
create function public.device_seen(p_token_hash text, p_incognito boolean, p_now timestamptz)
returns table (device_id uuid, user_id uuid, heartbeat_before timestamptz)
language plpgsql
set search_path = ''
as $$
#variable_conflict use_column
begin
  select d.id, d.user_id into device_id, user_id from public.devices d where d.token_hash = p_token_hash;
  if not found then
    return;
  end if;
  select max(d.last_heartbeat_at) into heartbeat_before from public.devices d where d.user_id = device_seen.user_id;
  update public.devices d set incognito_allowed = p_incognito, last_sync_at = p_now
    where d.id = device_seen.device_id;
  return next;
end
$$;

-- The heartbeat, and the gap before it if that is a violation: stored together, because once the
-- heartbeat is there nobody finds the gap again (HB-05).
create function public.device_beat(p_device_id uuid, p_gap_started_at timestamptz, p_now timestamptz)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
begin
  update public.devices set last_heartbeat_at = p_now where id = p_device_id returning user_id into v_user;
  if v_user is not null and p_gap_started_at is not null then
    insert into public.violations (user_id, kind, gap_started_at, at)
      values (v_user, 'heartbeat_gap', p_gap_started_at, p_now)
      on conflict (user_id, gap_started_at) do nothing;
  end if;
end
$$;

-- As in the grading migration, and it stores `violations`: off-task visits (SIG-04).
create or replace function public.save_work(p_contract_id uuid, p_revision integer, p_patch jsonb)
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

  -- The id comes from the browser, so a repeated report is known (SIG-04).
  insert into public.violations (id, user_id, session_id, kind, domain, at)
    select x.id, v_user, x."sessionId", 'off_task', x.domain, x.at
    from jsonb_to_recordset(p_patch -> 'violations') as x(id uuid, "sessionId" uuid, domain text, at timestamptz)
    on conflict (id) do nothing;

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

revoke all on function public.connect_device(uuid, uuid, text, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.device_seen(text, boolean, timestamptz) from public, anon, authenticated;
revoke all on function public.device_beat(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.connect_device(uuid, uuid, text, text, integer, timestamptz) to service_role;
grant execute on function public.device_seen(text, boolean, timestamptz) to service_role;
grant execute on function public.device_beat(uuid, timestamptz, timestamptz) to service_role;
