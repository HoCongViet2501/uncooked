-- The contract pages (M13b, TERM-01 to TERM-10). Rules stay in packages/core: these functions load
-- what it decides on and store what it decided.

-- With the rest days of the whole month, because sick days are counted by month (REST-06).
create or replace function public.load_work(p_user_id uuid) returns jsonb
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
      from public.rest_days r where r.contract_id = k.id and r.date >= date_trunc('month', o.date)::date),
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

create or replace function public.load_locks(p_user_id uuid, p_device_id uuid, p_since timestamptz) returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'contractId', c.id, 'revision', c.revision, 'status', c.status, 'sentence', c.commitment_sentence,
    -- Of the latest day; the profile may already carry the next zone (TERM-10).
    'tz', coalesce((select d.tz from public.day_plans d where d.contract_id = c.id and d.starts_at <= now()
        order by d.date desc limit 1), (select p.timezone from public.profiles p where p.id = c.user_id)),
    'streak', jsonb_build_object('current', c.current_streak, 'best', c.best_streak),
    'lockdowns', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind,
        'startsAt', l.starts_at, 'endsAt', l.ends_at) order by l.starts_at), '[]')
      from public.lockdowns l where l.user_id = p_user_id and l.ends_at > p_since),
    'unlocks', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'status', u.status,
        'requestedAt', u.requested_at, 'eligibleAt', u.eligible_at, 'grantedAt', u.granted_at,
        'expiresAt', u.expires_at) order by u.requested_at), '[]')
      from public.unlocks u where u.user_id = p_user_id and coalesce(u.granted_at, u.requested_at) > p_since),
    'usage', (select coalesce(jsonb_agg(jsonb_build_object('date', d.date, 'usedMin', d.budget_used_min,
        'deviceMin', coalesce(x.minutes, 0)) order by d.date), '[]')
      from public.usage_daily d
      left join public.device_usage x on x.device_id = p_device_id and x.date = d.date
      where d.user_id = p_user_id and d.date >= p_since::date))
  from public.contracts c
  where c.user_id = p_user_id and c.status = 'active';
$$;

-- Everything the contract pages show and core needs to change it. Null without an active contract.
create function public.load_terms(p_user_id uuid, p_now timestamptz) returns jsonb
language sql
stable
set search_path = ''
as $$
  select public.contract_json(c) || jsonb_build_object(
    'protectedBlocks', (select coalesce(jsonb_agg(jsonb_build_object('weekday', b.weekday, 'start', b.start_time,
        'end', b.end_time, 'label', b.label) order by b.weekday, b.start_time), '[]')
      from public.protected_blocks b where b.contract_id = c.id),
    'estimate', (select a.estimate from public.assessments a where a.contract_id = c.id and a.kind = 'placement' limit 1),
    -- Hours of the settled days that had a plan, with how much of it passed (JOB-02).
    'worked', (select coalesce(jsonb_agg(jsonb_build_object('hours', h.hours, 'quota', d.quota,
        'passed', (select count(*) from public.tasks t where t.contract_id = c.id and t.date = d.date and t.status = 'passed'))), '[]')
      from public.day_plans d
      cross join lateral (
        select sum(extract(epoch from (w ->> 'end')::interval - (w ->> 'start')::interval)) / 3600 as hours
        from jsonb_array_elements(d.windows) w where (w ->> 'tasks')::integer > 0) h
      where d.contract_id = c.id and d.settled_at is not null and d.planned_at is not null and h.hours > 0),
    -- From the month before on, so that every month that can still be asked for is whole.
    'restDays', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'date', r.date, 'kind', r.kind,
        'status', r.status, 'requestedAt', r.requested_at) order by r.date), '[]')
      from public.rest_days r where r.contract_id = c.id and r.status = 'approved' and r.date >= (p_now - interval '32 days')::date),
    'lockdowns', (select coalesce(jsonb_agg(jsonb_build_object('kind', l.kind, 'startsAt', l.starts_at,
        'endsAt', l.ends_at) order by l.starts_at), '[]')
      from public.lockdowns l where l.user_id = p_user_id and l.ends_at > p_now),
    'days', (select coalesce(jsonb_agg(public.day_json(d) order by d.date), '[]') from public.day_plans d
      where d.contract_id = c.id and d.ends_at > p_now - interval '2 days'),
    'studyDomains', (select coalesce(jsonb_agg(distinct x), '[]')
      from public.materials m cross join lateral unnest(m.domains) x where m.contract_id = c.id))
  from public.contracts c
  where c.user_id = p_user_id and c.status = 'active';
$$;

-- Stores what core decided about the contract, all or nothing. False if the contract changed since
-- it was loaded. Every part of p_patch is optional: {changes, cancelChange, protectedBlocks,
-- restDays, cancelRestDay, lockdowns, timezone, sick: {work, day, discipline}}.
create function public.save_terms(p_contract_id uuid, p_revision integer, p_patch jsonb) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if p_patch ? 'sick' then
    -- The tasks and sessions of the day; this checks and raises the revision (TERM-08).
    if not public.save_work(p_contract_id, p_revision, p_patch -> 'sick' -> 'work') then
      return false;
    end if;
    select c.user_id into v_user from public.contracts c where c.id = p_contract_id;
    update public.day_plans d set quota = x.quota, windows = x.windows
      from jsonb_to_record(p_patch -> 'sick' -> 'day') as x(date date, quota integer, windows jsonb)
      where d.contract_id = p_contract_id and d.date = x.date and d.settled_at is null;
    if not found then
      raise exception 'save_terms: no such day';
    end if;
    insert into public.discipline_records (user_id, kind, at)
      select v_user, x.kind, x.at
      from jsonb_to_recordset(p_patch -> 'sick' -> 'discipline') as x(kind public.discipline_kind, at timestamptz);
  else
    update public.contracts c set revision = c.revision + 1
      where c.id = p_contract_id and c.status = 'active' and c.revision = p_revision
      returning c.user_id into v_user;
    if not found then
      return false;
    end if;
  end if;

  insert into public.contract_changes (contract_id, user_id, change_group, kind, ops, requested_at, effective_at, applied_at)
    select p_contract_id, v_user, x."group", x.kind, x.ops, x."requestedAt", x."effectiveAt", x."appliedAt"
    from jsonb_to_recordset(p_patch -> 'changes') as x("group" public.change_group, kind public.change_kind, ops jsonb,
      "requestedAt" timestamptz, "effectiveAt" timestamptz, "appliedAt" timestamptz);
  if p_patch ? 'cancelChange' then
    update public.contract_changes x set cancelled_at = (p_patch -> 'cancelChange' ->> 'at')::timestamptz
      where x.id = (p_patch -> 'cancelChange' ->> 'id')::uuid and x.contract_id = p_contract_id
        and x.cancelled_at is null and x.applied_at is null;
    if not found then
      raise exception 'save_terms: no such change';
    end if;
  end if;

  if p_patch ? 'protectedBlocks' then
    delete from public.protected_blocks b where b.contract_id = p_contract_id;
    insert into public.protected_blocks (contract_id, user_id, weekday, start_time, end_time, label)
      select p_contract_id, v_user, x.weekday, x.start, x."end", x.label
      from jsonb_to_recordset(p_patch -> 'protectedBlocks') as x(weekday smallint, start text, "end" text, label text);
  end if;

  insert into public.rest_days (contract_id, user_id, date, kind, requested_at)
    select p_contract_id, v_user, x.date, x.kind, x."requestedAt"
    from jsonb_to_recordset(p_patch -> 'restDays') as x(date date, kind public.rest_kind, "requestedAt" timestamptz);
  if p_patch ? 'cancelRestDay' then
    -- Not kept: every settlement would load it again (REST-11).
    delete from public.rest_days r
      where r.id = (p_patch ->> 'cancelRestDay')::uuid and r.contract_id = p_contract_id and r.status = 'approved';
    if not found then
      raise exception 'save_terms: no such rest day';
    end if;
  end if;

  insert into public.lockdowns (user_id, kind, starts_at, ends_at)
    select v_user, x.kind, x."startsAt", x."endsAt"
    from jsonb_to_recordset(p_patch -> 'lockdowns') as x(kind public.lockdown_kind, "startsAt" timestamptz, "endsAt" timestamptz);

  if p_patch ? 'timezone' then
    insert into public.timezone_changes (user_id, from_tz, to_tz, requested_at, effective_at)
      select v_user, x."fromTz", x."toTz", x."requestedAt", x."effectiveAt"
      from jsonb_to_record(p_patch -> 'timezone') as x("fromTz" text, "toTz" text, "requestedAt" timestamptz, "effectiveAt" timestamptz);
    update public.profiles p set timezone = p_patch -> 'timezone' ->> 'toTz' where p.id = v_user;
  end if;
  return true;
end
$$;

revoke all on function public.load_terms(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.save_terms(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.load_terms(uuid, timestamptz) to service_role;
grant execute on function public.save_terms(uuid, integer, jsonb) to service_role;
