-- S5 spike schema. Prefix spike_ so it can live in a real project and be dropped by teardown.sql.
create table if not exists spike_users (
  id uuid primary key default gen_random_uuid(),
  tz text not null
);

create table if not exists spike_day_plans (
  user_id uuid not null references spike_users (id) on delete cascade,
  date date not null,
  status text not null check (status in ('pending', 'settled', 'planned')),
  plan_after timestamptz,
  settled_at timestamptz,
  planned_at timestamptz,
  primary key (user_id, date)
);

create table if not exists spike_tasks (
  id bigserial primary key,
  user_id uuid not null references spike_users (id) on delete cascade,
  date date not null,
  status text not null
);

create table if not exists spike_ledger (
  id bigserial primary key,
  user_id uuid not null references spike_users (id) on delete cascade,
  date date not null,
  delta int not null,
  reason text not null,
  created_at timestamptz not null default now()
);

alter table spike_users enable row level security;
alter table spike_day_plans enable row level security;
alter table spike_tasks enable row level security;
alter table spike_ledger enable row level security;

-- Settle up to p_limit users whose local day has ended, in one transaction.
-- Unfinished tasks become ledger +1 debt. Idempotent: only 'pending' rows are claimed.
create or replace function spike_settle_batch(p_now timestamptz, p_limit int)
returns table (user_id uuid, date date)
language sql
as $$
  with due as (
    select dp.user_id, dp.date
    from spike_day_plans dp
    join spike_users u on u.id = dp.user_id
    where dp.status = 'pending'
      and (p_now at time zone u.tz)::date > dp.date
    order by dp.date, dp.user_id
    limit p_limit
    for update of dp skip locked
  ),
  debt as (
    insert into spike_ledger (user_id, date, delta, reason)
    select t.user_id, t.date, 1, 'debt'
    from spike_tasks t
    join due on due.user_id = t.user_id and due.date = t.date
    where t.status <> 'passed'
    returning 1
  )
  update spike_day_plans dp
  set status = 'settled', settled_at = p_now
  from due
  where dp.user_id = due.user_id and dp.date = due.date
  returning dp.user_id, dp.date;
$$;

-- Reset to 50 users across offsets incl. +5:30, +5:45, +10:30, +13:45.
-- Each user has a pending plan for "yesterday" (relative to p_now in their tz) with 1 passed and 1 unfinished task.
create or replace function spike_reset(p_now timestamptz)
returns int
language plpgsql
as $$
declare
  zones text[] := array['Asia/Ho_Chi_Minh', 'America/New_York', 'Europe/London', 'Asia/Kolkata',
                        'Asia/Kathmandu', 'Australia/Adelaide', 'Pacific/Chatham'];
begin
  truncate spike_ledger, spike_tasks, spike_day_plans, spike_users;
  insert into spike_users (tz) select zones[1 + (i % array_length(zones, 1))] from generate_series(0, 49) i;
  insert into spike_day_plans (user_id, date, status)
    select id, (p_now at time zone tz)::date - 1, 'pending' from spike_users;
  insert into spike_tasks (user_id, date, status)
    select user_id, date, s from spike_day_plans, unnest(array['passed', 'scheduled']) s;
  return (select count(*) from spike_users);
end;
$$;
