-- Local development data (`pnpm db:reset`). Two users, password "uncooked-dev":
--   a@uncooked.local, b@uncooked.local
-- Each has an active dev-leetcode contract (Mon–Fri 20:00–21:00, Asia/Ho_Chi_Minh), yesterday
-- settled, today planned, one regular task for today and one debt task from yesterday.

do $$
declare
  u record;
  tz constant text := 'Asia/Ho_Chi_Minh';
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  yesterday date := today - 1;
  t_yesterday timestamptz := (today::timestamp) at time zone 'Asia/Ho_Chi_Minh';
  t_today timestamptz := ((today + 1)::timestamp) at time zone 'Asia/Ho_Chi_Minh';
  debt_task uuid;
begin
  for u in
    select * from (values
      ('a0000000-0000-4000-8000-00000000000a'::uuid, 'a@uncooked.local', 'c0000000-0000-4000-8000-00000000000a'::uuid),
      ('b0000000-0000-4000-8000-00000000000b'::uuid, 'b@uncooked.local', 'c0000000-0000-4000-8000-00000000000b'::uuid)
    ) as v(id, email, contract_id)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
      extensions.crypt('uncooked-dev', extensions.gen_salt('bf')), now(),
      '{"provider": "email", "providers": ["email"]}', '{}', now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text,
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
      'email', now(), now(), now());

    insert into public.profiles (id, display_name, timezone, age_confirmed)
    values (u.id, split_part(u.email, '@', 1), tz, true);

    insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, level, deadline,
      commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
    values (u.contract_id, u.id, 'dev-leetcode', 1,
      '{"text": "70% medium problems within 35 minutes"}', 'intermediate', today + 90,
      'Tôi chịu trách nhiệm với thời gian của mình', 1.5, 60, 'blacklist', 'active', now() - interval '7 days');

    insert into public.schedule_windows (contract_id, user_id, weekday, start_time, end_time)
    select u.contract_id, u.id, d, '20:00', '21:00' from generate_series(1, 5) as d;
    insert into public.protected_blocks (contract_id, user_id, weekday, start_time, end_time, label)
    select u.contract_id, u.id, d, '23:00', '24:00', 'sleep' from generate_series(1, 7) as d;
    insert into public.blocklists (contract_id, user_id, presets, custom_domains)
    values (u.contract_id, u.id, '{social, video}', '{youtube.com, facebook.com}');

    insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, quota, quota_ref,
      plan_after, planned_at, settled_at, quota_met, streak_after)
    values
      (u.contract_id, u.id, yesterday, tz, t_yesterday - interval '1 day', t_yesterday, 1, 2,
       t_yesterday - interval '1 day', t_yesterday - interval '1 day', t_yesterday, false, 0),
      (u.contract_id, u.id, today, tz, t_yesterday, t_today, 1, 2,
       t_yesterday + interval '10 minutes', t_yesterday + interval '12 minutes', null, null, null);

    insert into public.tasks (contract_id, user_id, date, task_type, candidate_id, title, why,
      timebox_min, difficulty, verify, allowed_domains, created_at)
    values (u.contract_id, u.id, today, 'lc_solve', 'two-sum-ii-input-array-is-sorted',
      'Two Sum II - Input Array Is Sorted', 'two-pointers: 3 problems solved so far', 35, 'medium',
      '[{"type": "leetcode_ac"}, {"type": "quiz", "questions": 3, "minCorrect": 2, "secondsPerQuestion": 45}]',
      '{leetcode.com}', t_yesterday + interval '12 minutes');

    insert into public.tasks (contract_id, user_id, date, task_type, candidate_id, title, timebox_min,
      difficulty, is_debt, debt_since, allowed_domains, created_at)
    values (u.contract_id, u.id, yesterday, 'lc_solve', '3sum', '3Sum', 40, 'medium', true, yesterday,
      '{leetcode.com}', t_yesterday - interval '1 day')
    returning id into debt_task;
    insert into public.debt_ledger (contract_id, user_id, task_id, delta, reason, at)
    values (u.contract_id, u.id, debt_task, 1, 'unfinished', t_yesterday);
  end loop;
end $$;
