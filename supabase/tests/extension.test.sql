-- Connected browsers, leisure minutes and the emergency unlock (M11).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'one@test.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'two@test.local');
insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, deadline,
    commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at, current_streak, best_streak) values
  ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'student-exam', 1, '{}', '2040-03-31', 'I sign.', 1.5, 60, 'blacklist', 'active', '2039-12-30T03:00Z', 4, 6),
  ('10000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e2', 'student-exam', 1, '{}', '2040-03-31', 'x', 1.5, 60, 'blacklist', 'terminated', '2039-12-30T03:00Z', 0, 0);

create function pg_temp.connect(p_user text, p_device uuid, p_hash text, p_max integer, p_now text) returns uuid language sql as $$
  select public.connect_device(('00000000-0000-0000-0000-0000000000' || p_user)::uuid, p_device, p_hash, 'bye-' || p_hash, p_max, p_now::timestamptz)
$$;
create function pg_temp.device(p_hash text) returns uuid language sql as $$ select id from public.devices where token_hash = p_hash $$;

-- EXT-01: connecting.
select isnt(pg_temp.connect('e1', null, 'h1', 10, '2040-01-08T10:00Z'), null, 'EXT-01: a new browser gets a device');
select is(pg_temp.connect('e1', pg_temp.device('h1'), 'h1b', 10, '2040-01-08T10:05Z'), pg_temp.device('h1b'), 'EXT-01: connecting again keeps the device');
select is(pg_temp.device('h1'), null, 'EXT-01: and its old token stops working');
select is((select uninstall_token_hash from public.devices where token_hash = 'h1b'), 'bye-h1b', 'SIG-09: the token for the uninstall page goes with it');
select isnt(pg_temp.connect('e2', pg_temp.device('h1b'), 'other', 10, '2040-01-08T10:06Z'), pg_temp.device('h1b'), 'EXT-01: the device of someone else is never taken over');
select is((select user_id from public.devices where token_hash = 'h1b'), '00000000-0000-0000-0000-0000000000e1'::uuid, 'EXT-01: it stays with its user');
select pg_temp.connect('e1', null, 'h2', 2, '2040-01-08T10:10Z');
select pg_temp.connect('e1', null, 'h3', 2, '2040-01-08T10:20Z');
select results_eq($$ select token_hash from public.devices where user_id = '00000000-0000-0000-0000-0000000000e1' order by 1 $$,
  $$ values ('h2'), ('h3') $$, 'EXT-01: too many devices: the one not seen for longest goes');
select is((select count(*)::int from public.devices where user_id = '00000000-0000-0000-0000-0000000000e2'), 1, 'EXT-01: those of other users stay');

-- SIG-06: every sync is a heartbeat; the one before counts over all browsers of the user.
create function pg_temp.seen(p_hash text, p_now text) returns text language sql as $$
  select (s.device_id = pg_temp.device(p_hash))::text || ' ' || right(s.user_id::text, 2) || ' '
    || coalesce(to_char(s.heartbeat_before at time zone 'UTC', 'HH24:MI'), 'none')
  from public.device_seen(p_hash, true, p_now::timestamptz) s
$$;
create function pg_temp.beat(p_hash text, p_now text, p_gap text default null) returns void language sql as $$
  select public.device_beat(pg_temp.device(p_hash), p_gap::timestamptz, p_now::timestamptz)
$$;
select is(pg_temp.seen('h2', '2040-01-08T11:00Z'), 'true e1 none', 'SIG-06: the first heartbeat has none before it');
select is(pg_temp.seen('h2', '2040-01-08T11:01Z'), 'true e1 none', 'SIG-06: being seen alone is no heartbeat yet');
select pg_temp.beat('h2', '2040-01-08T11:00Z');
select is(pg_temp.seen('h3', '2040-01-08T11:05Z'), 'true e1 11:00', 'SIG-06: another browser of the same user was there');
select pg_temp.beat('h3', '2040-01-08T11:05Z');
select is(pg_temp.seen('h3', '2040-01-08T11:10Z'), 'true e1 11:05', 'SIG-06: the latest one counts');
select is(pg_temp.seen('other', '2040-01-08T11:12Z'), 'true e2 none', 'SIG-06: other users do not');
select is(pg_temp.seen('nobody', '2040-01-08T11:12Z'), null, 'EXT-10: nobody has this token');
select pg_temp.beat('h3', '2040-01-08T11:10Z', '2040-01-08T10:00Z');
select pg_temp.beat('h2', '2040-01-08T11:15Z', '2040-01-08T10:00Z');
select results_eq($$ select kind::text, gap_started_at, at from public.violations where user_id = '00000000-0000-0000-0000-0000000000e1' $$,
  $$ values ('heartbeat_gap', '2040-01-08T10:00Z'::timestamptz, '2040-01-08T11:10Z'::timestamptz) $$, 'HB-05: the gap comes with the heartbeat, once');
select lives_ok($$ select public.device_beat('90000000-0000-0000-0000-0000000000e9', '2040-01-08T10:00Z', '2040-01-08T11:10Z') $$, 'a device that is gone is ignored');
select results_eq($$ select last_heartbeat_at, last_sync_at, incognito_allowed from public.devices where token_hash = 'h3' $$,
  $$ values ('2040-01-08T11:10Z'::timestamptz, '2040-01-08T11:10Z'::timestamptz, true) $$, 'SIG-06, ONB-16: stored on the device');

-- EXT-07: minutes.
select public.record_budget(pg_temp.device('h2'), '2040-01-08', 12);
select public.record_budget(pg_temp.device('h2'), '2040-01-08', 12);
select public.record_budget(pg_temp.device('h2'), '2040-01-08', 5);
select public.record_budget(pg_temp.device('h3'), '2040-01-08', 3);
select public.record_budget(pg_temp.device('h2'), '2040-01-08', 14);
create function pg_temp.used() returns integer language sql as $$
  select budget_used_min from public.usage_daily where user_id = '00000000-0000-0000-0000-0000000000e1' and date = '2040-01-08'
$$;
select is(pg_temp.used(), 17, 'EXT-07: a repeated or older report adds nothing; devices add up');
select is(public.load_locks('00000000-0000-0000-0000-0000000000e1', pg_temp.device('h3'), '2040-01-01T00:00Z') -> 'usage',
  '[{"date": "2040-01-08", "usedMin": 17, "deviceMin": 3}]'::jsonb, 'EXT-07: the total, and the part of this device');
delete from public.devices where token_hash = 'h2';
select is(pg_temp.used(), 17, 'EXT-07: the total stays when a device goes');
select lives_ok($$ select public.record_budget('90000000-0000-0000-0000-0000000000e9', '2040-01-08', 5) $$, 'an unknown device is ignored');

-- EXT-03 and what locks.
insert into public.lockdowns (user_id, kind, starts_at, ends_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'bankrupt', '2039-12-01T00:00Z', '2039-12-03T00:00Z'),
  ('00000000-0000-0000-0000-0000000000e1', 'voluntary', '2040-01-08T09:00Z', '2040-01-08T12:00Z'),
  ('00000000-0000-0000-0000-0000000000e2', 'voluntary', '2040-01-08T09:00Z', '2040-01-08T12:00Z');
select is(public.load_locks('00000000-0000-0000-0000-0000000000e2', null, '2040-01-01T00:00Z'), null, 'EXT-03: nothing without an active contract');
select is((select jsonb_agg(l ->> 'kind') from jsonb_array_elements(public.load_locks('00000000-0000-0000-0000-0000000000e1', null, '2040-01-01T00:00Z') -> 'lockdowns') l),
  '["voluntary"]'::jsonb, 'lockdowns of this user that are not long over');

-- EMG: request, then grant.
create function pg_temp.save(p_revision integer, p_patch jsonb) returns boolean language sql as $$
  select public.save_unlock('10000000-0000-0000-0000-0000000000e1', p_revision, p_patch)
$$;
select is(pg_temp.save(9, '{"unlock": {"status": "pending", "requestedAt": "2040-01-08T13:00Z", "eligibleAt": "2040-01-08T13:30Z"}, "streak": {"current": 4, "best": 6}, "discipline": []}'), false, 'a stale revision is refused');
select is(pg_temp.save(0, '{"unlock": {"status": "pending", "requestedAt": "2040-01-08T13:00Z", "eligibleAt": "2040-01-08T13:30Z"}, "streak": {"current": 4, "best": 6}, "discipline": []}'), true, 'EMG-01: a request is stored');
select results_eq($$ select u ->> 'status', u -> 'grantedAt' from jsonb_array_elements(public.load_locks('00000000-0000-0000-0000-0000000000e1', null, '2040-01-01T00:00Z') -> 'unlocks') u $$,
  $$ values ('pending', 'null'::jsonb) $$, 'and loaded again');
select is(pg_temp.save(1, jsonb_build_object('unlock', jsonb_build_object('id', (select id from public.unlocks where user_id = '00000000-0000-0000-0000-0000000000e1'),
  'status', 'granted', 'grantedAt', '2040-01-08T13:35Z', 'expiresAt', '2040-01-08T13:50Z'),
  'streak', '{"current": 0, "best": 6}'::jsonb, 'discipline', '[{"kind": "emergency_unlock", "at": "2040-01-08T13:35Z"}]'::jsonb)), true, 'EMG-01: a grant is stored');
select results_eq($$ select c.current_streak, c.best_streak, c.revision, u.status::text, u.expires_at, d.kind::text
    from public.contracts c join public.unlocks u using (user_id) join public.discipline_records d using (user_id)
    where c.id = '10000000-0000-0000-0000-0000000000e1' $$,
  $$ values (0, 6, 2, 'granted', '2040-01-08T13:50Z'::timestamptz, 'emergency_unlock') $$, 'EMG-01: with its end, the lost streak and the record');
insert into public.unlocks (id, user_id, requested_at, eligible_at) values
  ('40000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e2', '2040-01-08T13:00Z', '2040-01-08T13:30Z');
select throws_ok($$ select pg_temp.save(2, '{"unlock": {"id": "40000000-0000-0000-0000-0000000000e2", "status": "granted", "grantedAt": "2040-01-08T13:35Z", "expiresAt": "2040-01-08T13:50Z"}, "streak": {"current": 0, "best": 6}, "discipline": []}') $$,
  'P0001', null, 'the unlock of someone else is never granted');

-- Only the API may call these.
select is(has_function_privilege('authenticated', f, 'execute') or has_function_privilege('anon', f, 'execute'), false, f || ' is closed to clients')
from unnest(array['public.connect_device(uuid, uuid, text, text, integer, timestamptz)', 'public.record_budget(uuid, date, integer)',
  'public.load_locks(uuid, uuid, timestamptz)', 'public.save_unlock(uuid, integer, jsonb)', 'public.device_seen(text, boolean, timestamptz)',
  'public.device_beat(uuid, timestamptz, timestamptz)']) f;

select * from finish();
rollback;
