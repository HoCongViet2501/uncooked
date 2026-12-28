-- M11: browsers connected to the extension, their leisure minutes, and the emergency unlock.

-- The token opens /ext/* only. Like the uninstall token it is stored as a SHA-256 hash (EXT-01).
alter table public.devices
  add column token_hash text unique,
  add column last_sync_at timestamptz;

-- Clients see their devices, but no hashes.
revoke select on public.devices from authenticated;
grant select (id, user_id, kind, last_heartbeat_at, incognito_allowed, created_at, last_sync_at)
  on public.devices to authenticated;

-- Minutes as each browser counted them, so that a repeated report adds nothing (EXT-07).
create table public.device_usage (
  device_id uuid not null references public.devices (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  minutes integer not null default 0 check (minutes between 0 and 1500),
  primary key (device_id, date)
);
create index device_usage_user on public.device_usage (user_id, date);
alter table public.device_usage enable row level security;
grant select, insert, update, delete on table public.device_usage to service_role;

-- A new token for a browser of this user; the old one stops working. Without a known device a new
-- one is added, and the ones that were not seen for longest make room (EXT-01).
create function public.connect_device(p_user_id uuid, p_device_id uuid, p_token_hash text, p_max integer, p_now timestamptz)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- One connection of a user at a time, so that the limit holds.
  perform 1 from public.profiles where id = p_user_id for update;
  update public.devices set token_hash = p_token_hash, last_sync_at = p_now
    where id = p_device_id and user_id = p_user_id
    returning id into v_id;
  if v_id is null then
    insert into public.devices (user_id, token_hash, last_sync_at) values (p_user_id, p_token_hash, p_now)
      returning id into v_id;
    delete from public.devices d where d.user_id = p_user_id and d.id in (
      select x.id from public.devices x where x.user_id = p_user_id and x.id <> v_id
      order by coalesce(x.last_sync_at, x.created_at) desc, x.id offset greatest(p_max - 1, 0));
  end if;
  return v_id;
end
$$;

-- Adds what this browser counted since its last report. The total of the day never goes down.
create function public.record_budget(p_device_id uuid, p_date date, p_minutes integer)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
  v_before integer;
begin
  select user_id into v_user from public.devices where id = p_device_id;
  if v_user is null then
    return;
  end if;
  insert into public.device_usage (device_id, user_id, date) values (p_device_id, v_user, p_date)
    on conflict do nothing;
  select minutes into v_before from public.device_usage
    where device_id = p_device_id and date = p_date for update;
  if p_minutes <= v_before then
    return;
  end if;
  update public.device_usage set minutes = p_minutes where device_id = p_device_id and date = p_date;
  insert into public.usage_daily as u (user_id, date, budget_used_min) values (v_user, p_date, p_minutes - v_before)
    on conflict (user_id, date) do update set budget_used_min = u.budget_used_min + excluded.budget_used_min;
end
$$;

-- What locks and unlocks besides the work itself. Null without an active contract (EXT-03).
-- usage: the total of each day, and the part this device reported.
create function public.load_locks(p_user_id uuid, p_device_id uuid, p_since timestamptz) returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'contractId', c.id, 'revision', c.revision, 'status', c.status, 'sentence', c.commitment_sentence,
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

-- Stores a request for an emergency unlock, or its grant with what that costs, all or nothing.
-- False if the contract changed since it was loaded. p_patch: {unlock, streak, discipline}.
create function public.save_unlock(p_contract_id uuid, p_revision integer, p_patch jsonb)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
begin
  update public.contracts c
    set revision = c.revision + 1,
        current_streak = (p_patch -> 'streak' ->> 'current')::integer,
        best_streak = (p_patch -> 'streak' ->> 'best')::integer
    where c.id = p_contract_id and c.status = 'active' and c.revision = p_revision
    returning c.user_id into v_user;
  if not found then
    return false;
  end if;
  if p_patch -> 'unlock' ->> 'id' is null then
    insert into public.unlocks (user_id, status, requested_at, eligible_at)
      select v_user, x.status, x."requestedAt", x."eligibleAt"
      from jsonb_to_record(p_patch -> 'unlock') as x(status public.unlock_status,
        "requestedAt" timestamptz, "eligibleAt" timestamptz);
  else
    update public.unlocks u
      set status = x.status, granted_at = x."grantedAt", expires_at = x."expiresAt"
      from jsonb_to_record(p_patch -> 'unlock') as x(id uuid, status public.unlock_status,
        "grantedAt" timestamptz, "expiresAt" timestamptz)
      where u.id = x.id and u.user_id = v_user;
    if not found then
      raise exception 'save_unlock: unknown unlock';
    end if;
  end if;
  insert into public.discipline_records (user_id, kind, at)
    select v_user, x.kind, x.at
    from jsonb_to_recordset(p_patch -> 'discipline') as x(kind public.discipline_kind, at timestamptz);
  return true;
end
$$;

revoke all on function public.connect_device(uuid, uuid, text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.record_budget(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.load_locks(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.save_unlock(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.connect_device(uuid, uuid, text, integer, timestamptz) to service_role;
grant execute on function public.record_budget(uuid, date, integer) to service_role;
grant execute on function public.load_locks(uuid, uuid, timestamptz) to service_role;
grant execute on function public.save_unlock(uuid, integer, jsonb) to service_role;
