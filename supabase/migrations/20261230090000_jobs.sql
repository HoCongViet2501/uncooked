-- Hourly jobs, late starts and the outbox (M13a, JOB-01 to JOB-07). Rules stay in packages/core:
-- these functions choose which contracts need a look and store what core decided.

-- What the check of the plan said once a change of the schedule was in force (JOB-02). Shown only.
alter table public.contract_changes add column feasibility jsonb;

-- Contracts with changes that took effect and are not marked yet (JOB-01).
create function public.load_due_changes(p_now timestamptz, p_limit integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.contract_json(c) || jsonb_build_object(
    'protectedBlocks', (select coalesce(jsonb_agg(jsonb_build_object('weekday', b.weekday, 'start', b.start_time,
        'end', b.end_time) order by b.weekday, b.start_time), '[]')
      from public.protected_blocks b where b.contract_id = c.id),
    'estimate', (select a.estimate from public.assessments a where a.contract_id = c.id and a.kind = 'placement' limit 1))), '[]')
  from public.contracts c
  where c.id in (
    select k.id from public.contracts k
    where k.status = 'active' and exists (select 1 from public.contract_changes x
      where x.contract_id = k.id and x.applied_at is null and x.cancelled_at is null and x.effective_at <= p_now)
    -- So that a contract that keeps failing cannot hold up the others.
    order by random() limit p_limit);
$$;

-- False if the contract changed since it was loaded.
create function public.save_changes(p_contract_id uuid, p_revision integer, p_ids uuid[], p_applied_at timestamptz, p_feasibility jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.contracts set revision = revision + 1
    where id = p_contract_id and status = 'active' and revision = p_revision;
  if not found then
    return false;
  end if;
  update public.contract_changes set applied_at = p_applied_at, feasibility = p_feasibility
    where contract_id = p_contract_id and id = any (p_ids) and applied_at is null and cancelled_at is null;
  return true;
end
$$;

-- Contracts whose browsers are all silent since p_gap_since, unless that gap is stored already and
-- p_abandon_since is not reached (JOB-03). With the days that ended after the last heartbeat.
create function public.load_silent(p_now timestamptz, p_gap_since timestamptz, p_abandon_since timestamptz, p_limit integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with silent as (
    select c.id, c.user_id, c.revision, c.signed_at, c.last_warning_sent_at, h.heartbeat
    from public.contracts c
    cross join lateral (select max(d.last_heartbeat_at) as heartbeat from public.devices d where d.user_id = c.user_id) h
    where c.status = 'active' and coalesce(h.heartbeat, c.signed_at) <= p_gap_since
      and (coalesce(h.heartbeat, c.signed_at) <= p_abandon_since
        or (h.heartbeat is not null and not exists (select 1 from public.violations v
          where v.user_id = c.user_id and v.gap_started_at = h.heartbeat)))
    order by random() limit p_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object('contractId', s.id, 'userId', s.user_id, 'revision', s.revision,
    'signedAt', s.signed_at, 'lastWarningSentAt', s.last_warning_sent_at, 'lastHeartbeatAt', s.heartbeat,
    'days', (select coalesce(jsonb_agg(public.day_json(d) order by d.date), '[]') from public.day_plans d
      where d.contract_id = s.id and d.ends_at > coalesce(s.heartbeat, s.signed_at)))), '[]')
  from silent s;
$$;

-- Adds a mail to the outbox (JOB-06). False if the filter stops it or it is there already. The
-- same rules as canSend and enqueueNotification in packages/core (EXIT-04, EXIT-06).
create function public.enqueue_notification(p_contract_id uuid, p_kind text, p_key text, p_payload jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, contract_id, kind, dedupe_key, channel, payload)
    select c.user_id, c.id, p_kind, p_key, 'email', p_payload from public.contracts c
    where c.id = p_contract_id and (c.status = 'active' or p_kind = 'LAST_WARNING')
    on conflict do nothing;
  return found;
end
$$;

-- HB-02, all or nothing (JOB-04). p_heartbeat: the last one that was known when core decided.
create function public.abandon_contract(p_contract_id uuid, p_revision integer, p_heartbeat timestamptz, p_now timestamptz)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
begin
  update public.contracts c set status = 'abandoned', last_warning_sent_at = p_now, revision = c.revision + 1
    where c.id = p_contract_id and c.status = 'active' and c.revision = p_revision and c.last_warning_sent_at is null
      and not exists (select 1 from public.devices d where d.user_id = c.user_id
        and d.last_heartbeat_at > coalesce(p_heartbeat, '-infinity'))
    returning c.user_id into v_user;
  if not found then
    return false;
  end if;
  insert into public.discipline_records (user_id, kind, at) values (v_user, 'abandoned', p_now);
  perform public.enqueue_notification(p_contract_id, 'LAST_WARNING', null, '{}');
  return true;
end
$$;

-- Windows that are open since before p_late_since and may have been started too late (JOB-05).
create function public.load_late(p_now timestamptz, p_late_since timestamptz, p_limit integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  with late as (
    select d.contract_id, d.date, (w ->> 'startsAt')::timestamptz as starts_at
    from public.day_plans d
    join public.contracts c on c.id = d.contract_id and c.status = 'active'
    cross join lateral jsonb_array_elements(d.windows) w
    where d.settled_at is null and d.planned_at is not null
      and (w ->> 'startsAt')::timestamptz <= p_late_since and (w ->> 'endsAt')::timestamptz > p_now
      and not exists (select 1 from public.violations v
        where v.user_id = d.user_id and v.window_date = d.date and v.window_id = (w ->> 'id')::uuid)
      -- Started in time; core knows the rest of the rule.
      and not exists (select 1 from public.sessions x where x.user_id = d.user_id
        and x.started_at >= (w ->> 'startsAt')::timestamptz
        and x.started_at < (w ->> 'startsAt')::timestamptz + (p_now - p_late_since))
    order by random() limit p_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object('userId', d.user_id, 'day', public.day_json(d),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'date', t.date, 'status', t.status,
        'isDebt', t.is_debt, 'debtSince', t.debt_since, 'originTaskId', t.origin_task_id,
        'cancelReason', t.cancel_reason, 'attempts', t.attempts, 'createdAt', t.created_at,
        'passedAt', t.passed_at, 'allowedDomains', t.allowed_domains, 'timeboxMin', t.timebox_min,
        'quizVersion', t.quiz_version, 'submissions', '[]'::jsonb)), '[]')
      from public.tasks t where t.contract_id = d.contract_id and t.status in ('scheduled', 'active')
        and (t.is_debt or t.date = d.date)),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'taskId', x.task_id,
        'startedAt', x.started_at, 'endedAt', x.ended_at, 'violationCount', x.violation_count,
        'overtimeAt', x.overtime_at)), '[]')
      from public.sessions x join public.tasks t on t.id = x.task_id
      where t.contract_id = d.contract_id and (x.ended_at is null or x.ended_at > l.starts_at)))), '[]')
  from late l join public.day_plans d on d.contract_id = l.contract_id and d.date = l.date;
$$;

revoke all on function public.load_due_changes(timestamptz, integer) from public, anon, authenticated;
revoke all on function public.save_changes(uuid, integer, uuid[], timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.load_silent(timestamptz, timestamptz, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.enqueue_notification(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.abandon_contract(uuid, integer, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.load_late(timestamptz, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.load_due_changes(timestamptz, integer) to service_role;
grant execute on function public.save_changes(uuid, integer, uuid[], timestamptz, jsonb) to service_role;
grant execute on function public.load_silent(timestamptz, timestamptz, timestamptz, integer) to service_role;
grant execute on function public.enqueue_notification(uuid, text, text, jsonb) to service_role;
grant execute on function public.abandon_contract(uuid, integer, timestamptz, timestamptz) to service_role;
grant execute on function public.load_late(timestamptz, timestamptz, integer) to service_role;
