-- Local development data (`pnpm db:reset`). Two users, password "uncooked-dev":
--   a@uncooked.local, b@uncooked.local
-- Each has an active dev-leetcode contract (Mon–Fri 20:00–21:00, Asia/Ho_Chi_Minh), yesterday
-- settled, today planned, one regular task for today (weekdays) and one debt task from yesterday.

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

    -- The sign-up trigger created the profile; complete it as the setup page would.
    update public.profiles
    set display_name = split_part(u.email, '@', 1), timezone = tz, age_confirmed = true
    where id = u.id;

    insert into public.contracts (id, user_id, playbook_slug, playbook_version, goal, level, deadline,
      commitment_sentence, tasks_per_hour, budget_min, block_mode, status, signed_at)
    values (u.contract_id, u.id, 'dev-leetcode', 1,
      jsonb_build_object('statement', 'Giải được 70% bài medium trong 35 phút', 'metric', 'Tỉ lệ bài medium giải được trong 35 phút',
        'target', '70%', 'deadline', today + 90, 'assumptions', '[]'::jsonb), 'intermediate', today + 90,
      'Tôi chịu trách nhiệm với thời gian của mình', 1.5, 60, 'blacklist', 'active', now() - interval '7 days');

    insert into public.schedule_windows (contract_id, user_id, weekday, start_time, end_time)
    select u.contract_id, u.id, d, '20:00', '21:00' from generate_series(1, 5) as d;
    insert into public.protected_blocks (contract_id, user_id, weekday, start_time, end_time, label)
    select u.contract_id, u.id, d, '23:00', '24:00', 'sleep' from generate_series(1, 7) as d;
    insert into public.blocklists (contract_id, user_id, presets, custom_domains)
    values (u.contract_id, u.id, '{social, video}', '{youtube.com, facebook.com}');

    insert into public.roadmap_weeks (contract_id, user_id, week_index, objectives, model, prompt_version)
    select u.contract_id, u.id, i, jsonb_build_object('title', case when i < 6 then 'Đồ thị và cây' else 'Quy hoạch động' end,
      'items', jsonb_build_array('Giải 6 bài medium', 'Ôn lại 2 bài cũ'), 'chapterIds', '[]'::jsonb), 'seed', 'seed'
    from generate_series(0, 12) as i;
    insert into public.assessments (contract_id, user_id, kind, items, started_at, result)
    values (u.contract_id, u.id, 'placement', '{"type": "leetcode"}', now() - interval '7 days',
      '{"level": "intermediate", "weakAreas": ["graph", "dynamic-programming"], "solvedInTime": true, "solved": {"easy": 40, "medium": 25, "hard": 2}}');

    -- Day snapshots computed like core's buildDaySnapshot: windows of that weekday, nominal
    -- length × tasks_per_hour (QUOTA-01), quotaRef = max(1, ceil(weekly quota / 7)) = 1.
    insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, windows, quota,
      quota_ref, plan_after, planned_at, settled_at, quota_met, streak_after)
    select u.contract_id, u.id, d.date, tz,
      (d.date::timestamp) at time zone tz, ((d.date + 1)::timestamp) at time zone tz,
      coalesce(w.windows, '[]'), coalesce(w.quota, 0), 1,
      ((d.date::timestamp) at time zone tz) + interval '10 minutes',
      ((d.date::timestamp) at time zone tz) + interval '12 minutes',
      case when d.date = yesterday then t_yesterday end,
      case when d.date = yesterday then coalesce(w.quota, 0) = 0 end,
      case when d.date = yesterday then 0 end
    from (values (yesterday), (today)) as d(date)
    left join lateral (
      select
        jsonb_agg(jsonb_build_object(
          'id', sw.id, 'start', sw.start_time, 'end', sw.end_time,
          'startsAt', (d.date + sw.start_time::time) at time zone tz,
          'endsAt', (d.date + sw.end_time::time) at time zone tz,
          'tasks', greatest(1, floor(extract(epoch from sw.end_time::time - sw.start_time::time) / 3600 * 1.5)))
          order by sw.start_time) as windows,
        sum(greatest(1, floor(extract(epoch from sw.end_time::time - sw.start_time::time) / 3600 * 1.5)))::int as quota
      from public.schedule_windows sw
      where sw.contract_id = u.contract_id and sw.weekday = extract(isodow from d.date)
    ) w on true;

    -- A regular task for today only when today has quota.
    insert into public.tasks (contract_id, user_id, date, task_type, candidate_id, title, why,
      timebox_min, difficulty, verify, allowed_domains, created_at)
    select u.contract_id, u.id, today, 'lc_solve', 'two-sum-ii-input-array-is-sorted',
      'Two Sum II - Input Array Is Sorted', 'two-pointers: 3 problems solved so far', 35, 'medium',
      '[{"type": "leetcode_ac"}, {"type": "quiz", "questions": 3, "minCorrect": 2, "secondsPerQuestion": 45}]',
      '{leetcode.com}', t_yesterday + interval '12 minutes'
    where (select quota from public.day_plans where contract_id = u.contract_id and date = today) > 0;

    insert into public.tasks (contract_id, user_id, date, task_type, candidate_id, title, timebox_min,
      difficulty, is_debt, debt_since, allowed_domains, created_at)
    values (u.contract_id, u.id, yesterday, 'lc_solve', '3sum', '3Sum', 40, 'medium', true, yesterday,
      '{leetcode.com}', t_yesterday - interval '1 day')
    returning id into debt_task;
    insert into public.debt_ledger (contract_id, user_id, task_id, delta, reason, at)
    values (u.contract_id, u.id, debt_task, 1, 'unfinished', t_yesterday);
  end loop;
end $$;
