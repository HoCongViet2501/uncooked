-- The weekly report (M14b, REP-01 to REP-08). Rules stay in packages/core: load_week_ends finds the
-- contracts whose Sunday is settled, with the facts of that week; save_reports stores the numbers.

create function public.load_week_ends(p_now timestamptz, p_limit integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  with ends as (
    select c.id as contract_id, d.date as sunday, d.ends_at
    from public.contracts c
    -- The latest settled Sunday of the last week; older weeks are not made up for (REP-01).
    cross join lateral (
      select x.date, x.ends_at from public.day_plans x
      where x.contract_id = c.id and x.settled_at is not null and extract(isodow from x.date) = 7
        and x.ends_at > p_now - interval '7 days' and x.ends_at <= p_now
      order by x.date desc limit 1) d
    where c.status = 'active' and not exists (select 1 from public.weekly_reports r
      where r.user_id = c.user_id and r.week_start = d.date - 6)
    -- So that a contract that keeps failing cannot hold up the others.
    order by random() limit p_limit
  )
  select coalesce(jsonb_agg(public.contract_json(c) || jsonb_build_object(
    'sunday', e.sunday,
    'firstDay', (select min(d.date) from public.day_plans d where d.contract_id = c.id),
    'estimate', (select a.estimate from public.assessments a where a.contract_id = c.id and a.kind = 'placement' limit 1),
    -- As in load_due_changes, with the dates.
    'worked', (select coalesce(jsonb_agg(jsonb_build_object('date', d.date, 'hours', h.hours, 'quota', d.quota,
        'passed', (select count(*) from public.tasks t where t.contract_id = c.id and t.date = d.date and t.status = 'passed')) order by d.date), '[]')
      from public.day_plans d
      cross join lateral (
        select sum(extract(epoch from (w ->> 'end')::interval - (w ->> 'start')::interval)) / 3600 as hours
        from jsonb_array_elements(d.windows) w where (w ->> 'tasks')::integer > 0) h
      where d.contract_id = c.id and d.date <= e.sunday and d.settled_at is not null and d.planned_at is not null and h.hours > 0),
    'debts', (select count(*) from public.tasks t where t.contract_id = c.id and t.is_debt and t.status in ('scheduled', 'active')),
    -- Of this contract only: an earlier one may have ended in the same week.
    'violations', (select count(*) from public.violations v where v.user_id = c.user_id and v.at < e.ends_at
      and v.at >= (select min(d.starts_at) from public.day_plans d where d.contract_id = c.id and d.date >= e.sunday - 6)),
    'leisureMin', (select coalesce(sum(u.budget_used_min), 0) from public.usage_daily u where u.user_id = c.user_id
      and u.date <= e.sunday and u.date >= (select min(d.date) from public.day_plans d where d.contract_id = c.id and d.date >= e.sunday - 6)),
    'avgTimeboxMin', (select round(avg(t.timebox_min), 2) from public.tasks t where t.contract_id = c.id))), '[]')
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

revoke all on function public.load_week_ends(timestamptz, integer) from public, anon, authenticated;
revoke all on function public.save_reports(jsonb) from public, anon, authenticated;
grant execute on function public.load_week_ends(timestamptz, integer) to service_role;
grant execute on function public.save_reports(jsonb) to service_role;
