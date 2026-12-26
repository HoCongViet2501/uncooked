-- Task engine (M8, PLAN-01 to PLAN-12). Rules stay in packages/core: these functions choose which
-- days need a look, load what core needs in one snapshot, and store what core computed.

-- Counts the writes of contract state. A writer passes the revision it computed from; if it is
-- no longer the current one the write is refused and the caller loads again (decisions 2026-12-27).
alter table public.contracts add column revision integer not null default 0;

-- Shared candidates (LeetCode problems, models, repositories). The user's own chapters stay in
-- materials.extracted_outline and never come here.
create table public.pool_candidates (
  source text not null check (source in ('leetcode_pool', 'hf_models', 'github_repos')),
  id text not null check (length(id) between 1 and 200),
  title text not null,
  difficulty public.difficulty,
  tags text[] not null default '{}',
  detail text not null default '',
  refreshed_at timestamptz not null default now(),
  primary key (source, id)
);
create index pool_candidates_fresh on public.pool_candidates (source, refreshed_at desc);
alter table public.pool_candidates enable row level security;

-- Days cron has to work on. Core checks each again (planDue). Template plans go by the start of
-- their first window; the rest in random order, so a day that keeps failing cannot hold up others.
create function public.due_days(
  p_now timestamptz, p_guard_until timestamptz, p_late_since timestamptz, p_settle integer, p_guard integer, p_plan integer
) returns table (contract_id uuid, kind text)
language sql
stable
set search_path = ''
as $$
  with open_days as (
    select d.contract_id, d.date, d.ends_at, d.planned_at, d.plan_after,
      (select min((w ->> 'startsAt')::timestamptz) from jsonb_array_elements(d.windows) as w) as first_start,
      (select max((w ->> 'startsAt')::timestamptz) from jsonb_array_elements(d.windows) as w) as last_start
    from public.day_plans d
    join public.contracts c on c.id = d.contract_id and c.status = 'active'
    where d.settled_at is null
  ), due as (
    select o.contract_id, o.first_start,
      case
        when o.ends_at <= p_now then 'settle'
        when o.planned_at is not null then null
        when o.last_start < p_late_since then null
        when o.first_start <= p_guard_until then 'guard'
        when o.plan_after > p_now then null
        when o.first_start is null then 'guard'
        else 'plan'
      end as kind
    from open_days o
  ), ranked as (
    select due.contract_id, due.kind, row_number() over (partition by due.kind
      order by case when due.kind = 'guard' then due.first_start end nulls last, random()) as n
    from due where due.kind is not null
  )
  select r.contract_id, r.kind from ranked r
  where r.n <= case r.kind when 'settle' then p_settle when 'guard' then p_guard else p_plan end;
$$;

create function public.day_json(d public.day_plans) returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('date', d.date, 'tz', d.tz, 'startsAt', d.starts_at, 'endsAt', d.ends_at,
    'windows', d.windows, 'quota', d.quota, 'quotaRef', d.quota_ref, 'planAfter', d.plan_after,
    'plannedAt', d.planned_at, 'settledAt', d.settled_at, 'quotaMet', d.quota_met,
    'streakAfter', d.streak_after);
$$;

-- The signed terms and their changes; core derives the terms in force (CHG-11, TZ-01).
create function public.contract_json(c public.contracts) returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'contractId', c.id, 'userId', c.user_id, 'revision', c.revision, 'signedAt', c.signed_at,
    'playbook', jsonb_build_object('slug', c.playbook_slug, 'version', c.playbook_version),
    'goal', c.goal, 'level', c.level, 'deadline', c.deadline, 'tasksPerHour', c.tasks_per_hour,
    'budgetMin', c.budget_min, 'blockMode', c.block_mode,
    'timezone', (select p.timezone from public.profiles p where p.id = c.user_id),
    'locale', (select p.locale from public.profiles p where p.id = c.user_id),
    'blocklist', (select jsonb_build_object('presets', b.presets, 'custom', b.custom_domains, 'whitelist', b.whitelist)
      from public.blocklists b where b.contract_id = c.id),
    'schedule', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'weekday', w.weekday,
        'start', w.start_time, 'end', w.end_time) order by w.weekday, w.start_time), '[]')
      from public.schedule_windows w where w.contract_id = c.id),
    'changes', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'group', x.change_group, 'kind', x.kind,
        'ops', x.ops, 'requestedAt', x.requested_at, 'effectiveAt', x.effective_at,
        'appliedAt', x.applied_at, 'cancelledAt', x.cancelled_at) order by x.requested_at), '[]')
      from public.contract_changes x where x.contract_id = c.id),
    'timezoneChanges', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'fromTz', t.from_tz, 'toTz', t.to_tz,
        'requestedAt', t.requested_at, 'effectiveAt', t.effective_at) order by t.requested_at), '[]')
      from public.timezone_changes t
      -- Older ones belong to an earlier contract; the profile may have been edited since (PROF-02).
      where t.user_id = c.user_id and t.requested_at >= c.signed_at));
$$;

-- Everything core needs to settle the open day and create the next one. Null if there is none.
create function public.load_settlement(p_contract_id uuid) returns jsonb
language sql
stable
set search_path = ''
as $$
  select public.contract_json(c) || jsonb_build_object(
    'streak', jsonb_build_object('current', c.current_streak, 'best', c.best_streak),
    'day', public.day_json(d),
    'restDays', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'date', r.date, 'kind', r.kind,
        'status', r.status, 'requestedAt', r.requested_at)), '[]')
      from public.rest_days r where r.contract_id = c.id and r.date >= d.date),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'date', t.date, 'status', t.status,
        'isDebt', t.is_debt, 'debtSince', t.debt_since, 'originTaskId', t.origin_task_id,
        'cancelReason', t.cancel_reason, 'attempts', t.attempts, 'createdAt', t.created_at,
        'passedAt', t.passed_at, 'allowedDomains', t.allowed_domains, 'timeboxMin', t.timebox_min,
        'quizVersion', t.quiz_version,
        'submissions', (select coalesce(jsonb_agg(jsonb_build_object('attemptNo', s.attempt_no,
            'submittedAt', s.submitted_at, 'verdict', s.verdict, 'verdictAt', s.verdict_at,
            'verifier', s.verifier) order by s.attempt_no), '[]')
          from public.submissions s where s.task_id = t.id)) order by t.created_at), '[]')
      from public.tasks t
      where t.contract_id = c.id
        and (t.date = d.date or (t.is_debt and t.status not in ('passed', 'failed', 'cancelled')))),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'taskId', x.task_id,
        'startedAt', x.started_at, 'endedAt', x.ended_at, 'violationCount', x.violation_count,
        'overtimeAt', x.overtime_at)), '[]')
      from public.sessions x join public.tasks t on t.id = x.task_id
      where t.contract_id = c.id and x.ended_at is null),
    'unlocks', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'status', u.status,
        'requestedAt', u.requested_at, 'eligibleAt', u.eligible_at, 'grantedAt', u.granted_at,
        'expiresAt', u.expires_at)), '[]')
      from public.unlocks u
      where u.user_id = c.user_id and u.granted_at >= d.starts_at and u.granted_at < d.ends_at),
    'appeals', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'taskId', s.task_id,
        'attemptNo', s.attempt_no, 'requestedAt', a.requested_at, 'result', a.result,
        'resolvedAt', a.resolved_at)), '[]')
      from public.appeals a
      join public.submissions s on s.id = a.submission_id
      join public.tasks t on t.id = s.task_id
      where t.contract_id = c.id and a.result is null))
  from public.contracts c
  join public.day_plans d on d.contract_id = c.id and d.settled_at is null
  where c.id = p_contract_id and c.status = 'active'
  order by d.date
  limit 1;
$$;

-- Stores one settled day and the next one, all or nothing. False if the state changed meanwhile.
-- p_patch: {day, streak, tasks, sessions, ledger, lockdowns, discipline, next}, only changed rows.
create function public.save_settlement(p_contract_id uuid, p_revision integer, p_patch jsonb)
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
  update public.day_plans d
    set settled_at = x."settledAt", quota = x.quota, quota_met = x."quotaMet", streak_after = x."streakAfter"
    from jsonb_to_record(p_patch -> 'day') as x(date date, "settledAt" timestamptz, quota integer,
      "quotaMet" boolean, "streakAfter" integer)
    where d.contract_id = p_contract_id and d.date = x.date and d.settled_at is null;
  if not found then
    return false;
  end if;

  update public.tasks t
    set status = x.status, is_debt = x."isDebt", debt_since = x."debtSince", cancel_reason = x."cancelReason"
    from jsonb_to_recordset(p_patch -> 'tasks') as x(id uuid, status public.task_status,
      "isDebt" boolean, "debtSince" date, "cancelReason" public.cancel_reason)
    where t.id = x.id and t.contract_id = p_contract_id;
  get diagnostics v_count = row_count;
  if v_count <> jsonb_array_length(p_patch -> 'tasks') then
    raise exception 'save_settlement: unknown task';
  end if;
  update public.sessions s
    set ended_at = x."endedAt"
    from jsonb_to_recordset(p_patch -> 'sessions') as x(id uuid, "endedAt" timestamptz)
    where s.id = x.id and s.user_id = v_user;
  insert into public.debt_ledger (contract_id, user_id, task_id, delta, reason, at)
    select p_contract_id, v_user, x."taskId", x.delta, x.reason, x.at
    from jsonb_to_recordset(p_patch -> 'ledger') as x("taskId" uuid, delta integer,
      reason public.ledger_reason, at timestamptz);
  insert into public.lockdowns (user_id, kind, starts_at, ends_at)
    select v_user, x.kind, x."startsAt", x."endsAt"
    from jsonb_to_recordset(p_patch -> 'lockdowns') as x(kind public.lockdown_kind,
      "startsAt" timestamptz, "endsAt" timestamptz);
  insert into public.discipline_records (user_id, kind, at)
    select v_user, x.kind, x.at
    from jsonb_to_recordset(p_patch -> 'discipline') as x(kind public.discipline_kind, at timestamptz);
  insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, windows, quota, quota_ref, plan_after)
    select p_contract_id, v_user, x.date, x.tz, x."startsAt", x."endsAt", x.windows, x.quota, x."quotaRef", x."planAfter"
    from jsonb_to_record(p_patch -> 'next') as x(date date, tz text, "startsAt" timestamptz, "endsAt" timestamptz,
      windows jsonb, quota integer, "quotaRef" integer, "planAfter" timestamptz);
  update public.contracts
    set revision = revision + 1,
        current_streak = (p_patch -> 'streak' ->> 'current')::integer,
        best_streak = (p_patch -> 'streak' ->> 'best')::integer
    where id = p_contract_id;
  return true;
end
$$;

-- Everything the planner reads about one contract. Null if there is no open day.
create function public.load_planning(p_contract_id uuid) returns jsonb
language sql
stable
set search_path = ''
as $$
  select public.contract_json(c) || jsonb_build_object(
    'day', public.day_json(d),
    'firstDay', (select min(f.date) from public.day_plans f where f.contract_id = c.id),
    'weakAreas', coalesce((select a.result -> 'weakAreas' from public.assessments a
      where a.contract_id = c.id and a.kind = 'placement' limit 1), '[]'),
    'roadmap', (select coalesce(jsonb_agg(w.objectives order by w.week_index), '[]')
      from public.roadmap_weeks w where w.contract_id = c.id),
    'materials', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title,
        'domains', m.domains, 'outline', m.extracted_outline) order by m.created_at), '[]')
      from public.materials m where m.contract_id = c.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('taskType', t.task_type,
        'candidateId', t.candidate_id, 'title', t.title, 'date', t.date, 'status', t.status,
        'isDebt', t.is_debt, 'passedAt', t.passed_at,
        'overtime', exists (select 1 from public.sessions s where s.task_id = t.id and s.overtime_at is not null))
        order by t.date, t.created_at), '[]')
      from public.tasks t where t.contract_id = c.id))
  from public.contracts c
  join public.day_plans d on d.contract_id = c.id and d.settled_at is null
  where c.id = p_contract_id and c.status = 'active'
  order by d.date
  limit 1;
$$;

-- Keeps other runs off a day while this one asks the AI. False if another run has it.
create function public.claim_plan(p_contract_id uuid, p_date date, p_now timestamptz, p_until timestamptz)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.day_plans set plan_after = p_until
    where contract_id = p_contract_id and date = p_date and planned_at is null and settled_at is null
      and plan_after <= p_now;
  return found;
end
$$;

-- Stores the tasks of a day once. p_quota: the quota they were written for (a sick day may have
-- changed it meanwhile, REST-05). p_day: {quota, windows} as planned; a late plan has fewer tasks.
create function public.save_plan(
  p_contract_id uuid, p_date date, p_quota integer, p_planned_at timestamptz, p_day jsonb,
  p_tasks jsonb
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
  v_task jsonb;
  v_id uuid;
begin
  -- The same lock as save_settlement, so a day is never planned and settled at once.
  select user_id into v_user from public.contracts
    where id = p_contract_id and status = 'active'
    for update;
  if not found then
    return false;
  end if;
  update public.day_plans
    set planned_at = p_planned_at, quota = (p_day ->> 'quota')::integer, windows = p_day -> 'windows'
    where contract_id = p_contract_id and date = p_date and quota = p_quota
      and planned_at is null and settled_at is null;
  if not found then
    return false;
  end if;
  for v_task in select value from jsonb_array_elements(p_tasks) loop
    insert into public.tasks (contract_id, user_id, date, window_id, task_type, candidate_id, title, why,
        instructions, timebox_min, difficulty, acceptance, verify, allowed_domains, model, prompt_version, created_at)
      select p_contract_id, v_user, p_date, x."windowId", x."taskType", x."candidateId", x.title, x.why,
        x.instructions, x."timeboxMin", x.difficulty, x.acceptance, x.verify, x."allowedDomains", x.model,
        x."promptVersion", p_planned_at
      from jsonb_to_record(v_task) as x("windowId" uuid, "taskType" text, "candidateId" text, title text, why text,
        instructions jsonb, "timeboxMin" integer, difficulty public.difficulty, acceptance jsonb, verify jsonb,
        "allowedDomains" text[], model text, "promptVersion" text)
      returning id into v_id;
    -- Version 1 is the quiz of the first attempt (ATT-03).
    if jsonb_typeof(v_task -> 'quiz') = 'object' then
      insert into public.quizzes (task_id, user_id, version, items, answers)
        values (v_id, v_user, 1, v_task -> 'quiz' -> 'items', v_task -> 'quiz' -> 'answers');
    end if;
  end loop;
  update public.contracts set revision = revision + 1 where id = p_contract_id;
  return true;
end
$$;

-- Only apps/api calls them and reads the pool.
revoke all on table public.pool_candidates from public, anon, authenticated;
grant select, insert, update, delete on table public.pool_candidates to service_role;
revoke all on function public.day_json(public.day_plans) from public, anon, authenticated;
revoke all on function public.contract_json(public.contracts) from public, anon, authenticated;
revoke all on function public.due_days(timestamptz, timestamptz, timestamptz, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.load_settlement(uuid) from public, anon, authenticated;
revoke all on function public.save_settlement(uuid, integer, jsonb) from public, anon, authenticated;
revoke all on function public.load_planning(uuid) from public, anon, authenticated;
revoke all on function public.claim_plan(uuid, date, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.save_plan(uuid, date, integer, timestamptz, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.day_json(public.day_plans) to service_role;
grant execute on function public.contract_json(public.contracts) to service_role;
grant execute on function public.due_days(timestamptz, timestamptz, timestamptz, integer, integer, integer) to service_role;
grant execute on function public.load_settlement(uuid) to service_role;
grant execute on function public.save_settlement(uuid, integer, jsonb) to service_role;
grant execute on function public.load_planning(uuid) to service_role;
grant execute on function public.claim_plan(uuid, date, timestamptz, timestamptz) to service_role;
grant execute on function public.save_plan(uuid, date, integer, timestamptz, jsonb, jsonb) to service_role;
