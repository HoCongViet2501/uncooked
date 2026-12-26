-- Ending a contract and sending mail (M14a, OUT-01 to OUT-11). Rules stay in packages/core.

-- When a mail was last tried; until then nobody else takes it (OUT-08).
alter table public.notifications add column tried_at timestamptz;

-- What a contract holds of the last p_days days before p_at (OUT-01).
create function public.exit_work(p_contract_id uuid, p_at timestamptz, p_days integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'signedAt', c.signed_at,
    'streak', c.current_streak,
    'passed', (select count(*) from public.tasks t where t.contract_id = c.id and t.status = 'passed'
      and t.passed_at > p_at - make_interval(days => p_days) and t.passed_at <= p_at),
    'debts', (select count(*) from public.tasks t where t.contract_id = c.id and t.is_debt
      and t.status not in ('passed', 'failed', 'cancelled')),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('startedAt', x.started_at, 'endedAt', x.ended_at,
        'timeboxMin', t.timebox_min, 'active', t.status = 'active') order by x.started_at), '[]')
      from public.sessions x join public.tasks t on t.id = x.task_id
      where t.contract_id = c.id and x.started_at <= p_at
        and (x.ended_at is null or x.ended_at > p_at - make_interval(days => p_days))))
  from public.contracts c where c.id = p_contract_id;
$$;

-- The active contract of a user, or of the browser that owns an uninstall token (then with the time
-- any other browser was last heard of). Null for a token that nobody has (EXIT-05).
create function public.load_exit(p_user_id uuid, p_token_hash text, p_now timestamptz, p_days integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  with who as (
    select p_user_id as user_id, null::uuid as device_id where p_token_hash is null and p_user_id is not null
    union all
    select d.user_id, d.id from public.devices d where d.uninstall_token_hash = p_token_hash
  )
  select jsonb_build_object(
    'otherSeenAt', (select max(greatest(d.last_sync_at, d.last_heartbeat_at)) from public.devices d
      where d.user_id = w.user_id and d.id <> w.device_id and d.token_hash is not null),
    'contract', (select jsonb_build_object('id', c.id, 'revision', c.revision, 'status', c.status,
        'signedAt', c.signed_at, 'lastWarningSentAt', c.last_warning_sent_at,
        'work', public.exit_work(c.id, p_now, p_days))
      from public.contracts c where c.user_id = w.user_id and c.status = 'active'))
  from who w;
$$;

-- What core decided, all or nothing (OUT-03). With a token the browser is forgotten, whether or not a
-- contract ends (OUT-04); its row stays, because the minutes it counted are still true.
create function public.end_contract(p_contract_id uuid, p_revision integer, p_status public.contract_status,
  p_warned_at timestamptz, p_discipline jsonb, p_token_hash text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if p_token_hash is not null then
    update public.devices set token_hash = null, uninstall_token_hash = null
      where uninstall_token_hash = p_token_hash
      returning user_id into v_user;
    if not found then
      return false;
    end if;
  end if;
  if p_contract_id is null then
    return p_token_hash is not null;
  end if;
  update public.contracts c set status = p_status, last_warning_sent_at = p_warned_at, revision = c.revision + 1
    where c.id = p_contract_id and c.status = 'active' and c.revision = p_revision
      -- Active: another browser goes on. The new revision makes whoever decided meanwhile decide again.
      and (p_status in ('terminated', 'abandoned') or (p_status = 'active' and p_token_hash is not null)) and (v_user is null or c.user_id = v_user)
    returning c.user_id into v_user;
  if not found then
    -- Undoes the update above as well: a token is only used up together with what it does.
    raise no_data_found;
  end if;
  insert into public.discipline_records (user_id, kind, at)
    select v_user, r.kind, r.at from jsonb_to_recordset(p_discipline) as r(kind public.discipline_kind, at timestamptz);
  return true;
exception when no_data_found then
  return false;
end
$$;

-- The one place that reads addresses, and only those that their owner confirmed (OUT-07). It is in
-- the schema that no client and no API can use, like the other security definer function.
create function private.confirmed_email(p_user_id uuid) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text from auth.users u where u.id = p_user_id and u.email_confirmed_at is not null;
$$;

-- Mail to send now, taken by one run at a time (OUT-07 to OUT-10). Mail older than p_since is over.
create function public.claim_emails(p_now timestamptz, p_since timestamptz, p_tried_before timestamptz,
  p_days integer, p_limit integer)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  update public.notifications set status = 'suppressed' where status = 'pending' and created_at < p_since;
  with taken as (
    update public.notifications set tried_at = p_now
      where id in (select n.id from public.notifications n
        where n.status = 'pending' and n.channel = 'email' and (n.tried_at is null or n.tried_at < p_tried_before)
        order by n.tried_at nulls first, n.created_at limit p_limit for update skip locked)
      returning id, user_id, contract_id, kind, created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'kind', k.kind, 'locale', p.locale,
      'to', private.confirmed_email(k.user_id),
      'signedAgain', exists (select 1 from public.contracts a where a.user_id = k.user_id and a.status = 'active'),
      'contract', case when c.id is not null then jsonb_build_object('status', c.status, 'signedAt', c.signed_at,
        'lastWarningSentAt', c.last_warning_sent_at,
        -- As it was when it ended, so that a second try is the same mail (OUT-10).
        'work', public.exit_work(c.id, coalesce(c.last_warning_sent_at, p_now), p_days)) end) order by k.created_at), '[]')
    into v_rows
    from taken k join public.profiles p on p.id = k.user_id left join public.contracts c on c.id = k.contract_id;
  return v_rows;
end
$$;

-- How each of them went. What is not named stays pending for the next run (OUT-08).
create function public.finish_emails(p_rows jsonb, p_now timestamptz) returns void
language sql
set search_path = ''
as $$
  update public.notifications n
    set status = r.status, sent_at = case when r.status = 'sent' then p_now end
    from jsonb_to_recordset(p_rows) as r(id uuid, status public.notification_status)
    where n.id = r.id and n.status = 'pending';
$$;

revoke all on function public.exit_work(uuid, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.load_exit(uuid, text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.end_contract(uuid, integer, public.contract_status, timestamptz, jsonb, text) from public, anon, authenticated;
revoke all on function private.confirmed_email(uuid) from public, anon, authenticated;
revoke all on function public.claim_emails(timestamptz, timestamptz, timestamptz, integer, integer) from public, anon, authenticated;
revoke all on function public.finish_emails(jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.exit_work(uuid, timestamptz, integer) to service_role;
grant execute on function public.load_exit(uuid, text, timestamptz, integer) to service_role;
grant execute on function public.end_contract(uuid, integer, public.contract_status, timestamptz, jsonb, text) to service_role;
grant usage on schema private to service_role;
grant execute on function private.confirmed_email(uuid) to service_role;
grant execute on function public.claim_emails(timestamptz, timestamptz, timestamptz, integer, integer) to service_role;
grant execute on function public.finish_emails(jsonb, timestamptz) to service_role;
