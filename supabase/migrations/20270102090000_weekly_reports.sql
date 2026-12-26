-- The weekly report (M14b, REP-01 to REP-08). Rules stay in packages/core: load_week_ends finds the
-- contracts whose Sunday is settled, with the facts of that week; save_reports stores the numbers.

-- Hours of the settled days that had a plan, up to p_until, with how much of it passed (JOB-02, REP-04).
-- A task that replaced a failed one counts for the day the first of them was given (REP-02).
create function public.worked_days(p_contract_id uuid, p_until date) returns jsonb
language sql
stable
set search_path = ''
as $$
  with recursive given as (
    select t.id, t.status, t.date from public.tasks t where t.contract_id = p_contract_id and t.origin_task_id is null
    union all
    select t.id, t.status, g.date from public.tasks t join given g on t.origin_task_id = g.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('date', d.date, 'hours', h.hours, 'quota', d.quota,
      'passed', (select count(*) from given g where g.date = d.date and g.status = 'passed')) order by d.date), '[]')
  from public.day_plans d
  cross join lateral (
    select sum(extract(epoch from (w ->> 'end')::interval - (w ->> 'start')::interval)) / 3600 as hours
    from jsonb_array_elements(d.windows) w where (w ->> 'tasks')::integer > 0) h
  where d.contract_id = p_contract_id and d.date <= p_until and d.settled_at is not null and d.planned_at is not null
    and h.hours > 0;
$$;

-- As in the jobs migration; only the worked days are counted by the function above.
create or replace function public.load_due_changes(p_now timestamptz, p_limit integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.contract_json(c) || jsonb_build_object(
    'protectedBlocks', (select coalesce(jsonb_agg(jsonb_build_object('weekday', b.weekday, 'start', b.start_time,
        'end', b.end_time) order by b.weekday, b.start_time), '[]')
      from public.protected_blocks b where b.contract_id = c.id),
    'estimate', (select a.estimate from public.assessments a where a.contract_id = c.id and a.kind = 'placement' limit 1),
    'worked', public.worked_days(c.id, 'infinity'))), '[]')
  from public.contracts c
  where c.id in (
    select k.id from public.contracts k
    where k.status = 'active' and exists (select 1 from public.contract_changes x
      where x.contract_id = k.id and x.applied_at is null and x.cancelled_at is null and x.effective_at <= p_now)
    -- So that a contract that keeps failing cannot hold up the others.
    order by random() limit p_limit);
$$;

create function public.load_week_ends(p_now timestamptz, p_limit integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  with ends as (
    select c.id as contract_id, d.date as sunday, d.ends_at
    from public.contracts c
    -- The latest Sunday, once it is settled; older weeks are not made up for (REP-01).
    cross join lateral (
      select x.date, x.ends_at, x.settled_at from public.day_plans x
      where x.contract_id = c.id and extract(isodow from x.date) = 7
        and x.ends_at > p_now - interval '7 days' and x.ends_at <= p_now
      order by x.date desc limit 1) d
    where c.status = 'active' and d.settled_at is not null and not exists (select 1 from public.weekly_reports r
      where r.user_id = c.user_id and r.week_start = d.date - 6)
    -- So that a contract that keeps failing cannot hold up the others.
    order by random() limit p_limit
  )
  select coalesce(jsonb_agg(public.contract_json(c) || jsonb_build_object(
    'sunday', e.sunday,
    'firstDay', (select min(d.date) from public.day_plans d where d.contract_id = c.id),
    'estimate', (select a.estimate from public.assessments a where a.contract_id = c.id and a.kind = 'placement' limit 1),
    'worked', public.worked_days(c.id, e.sunday),
    'debts', (select count(*) from public.tasks t where t.contract_id = c.id and t.is_debt and t.status not in ('passed', 'failed', 'cancelled')),
    -- Of this contract only: an earlier one may have ended in the same week.
    'violations', (select count(*) from public.violations v where v.user_id = c.user_id and v.at < e.ends_at
      and v.at >= (select min(d.starts_at) from public.day_plans d where d.contract_id = c.id and d.date >= e.sunday - 6)),
    'leisureMin', (select coalesce(sum(u.budget_used_min), 0) from public.usage_daily u where u.user_id = c.user_id
      and u.date <= e.sunday and u.date >= (select min(d.date) from public.day_plans d where d.contract_id = c.id and d.date >= e.sunday - 6)),
    'timeboxes', (select jsonb_build_object('count', count(*), 'minutes', coalesce(sum(t.timebox_min), 0)) from public.tasks t where t.contract_id = c.id))), '[]')
  from ends e join public.contracts c on c.id = e.contract_id;
$$;

-- One report a week, and none for a contract that ended meanwhile (REP-07).
create function public.save_reports(p_rows jsonb) returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.weekly_reports (user_id, week_start, stats, forecast)
    select c.user_id, r."weekStart", r.stats, nullif(r.forecast, 'null'::jsonb)
    from jsonb_to_recordset(p_rows) as r("contractId" uuid, "weekStart" date, stats jsonb, forecast jsonb)
    join public.contracts c on c.id = r."contractId" and c.status = 'active'
    on conflict (user_id, week_start) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

revoke all on function public.worked_days(uuid, date) from public, anon, authenticated;
revoke all on function public.load_week_ends(timestamptz, integer) from public, anon, authenticated;
revoke all on function public.save_reports(jsonb) from public, anon, authenticated;
grant execute on function public.worked_days(uuid, date) to service_role;
grant execute on function public.load_week_ends(timestamptz, integer) to service_role;
grant execute on function public.save_reports(jsonb) to service_role;
