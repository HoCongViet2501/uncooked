-- Onboarding steps 5 and 6 (M7a, ONB-11 to ONB-13).

-- The AI's hours estimate {minHours, maxHours, why, model, promptVersion}. It lives on the placement
-- it was made from, so replacing the placement also drops the estimate (ONB-12).
alter table public.assessments add column estimate jsonb;

-- These functions only store what packages/core accepted; several tables change together. Each one
-- locks the draft first and returns false if it is gone, signed or not the caller's.
create function public.save_schedule(
  p_user_id uuid, p_contract_id uuid, p_windows jsonb, p_blocks jsonb
) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.contracts
    where id = p_contract_id and user_id = p_user_id and status = 'draft'
    for update;
  if not found then
    return false;
  end if;
  delete from public.schedule_windows where contract_id = p_contract_id;
  delete from public.protected_blocks where contract_id = p_contract_id;
  insert into public.schedule_windows (contract_id, user_id, weekday, start_time, end_time)
    select p_contract_id, p_user_id, w.weekday, w."start", w."end"
    from jsonb_to_recordset(p_windows) as w(weekday smallint, "start" text, "end" text);
  insert into public.protected_blocks (contract_id, user_id, weekday, start_time, end_time, label)
    select p_contract_id, p_user_id, b.weekday, b."start", b."end", b.label
    from jsonb_to_recordset(p_blocks) as b(weekday smallint, "start" text, "end" text, label text);
  return true;
end
$$;

-- p_weeks: objectives in week order. The roadmap keeps the model and prompt that wrote it.
create function public.extend_deadline(
  p_user_id uuid, p_contract_id uuid, p_old_deadline date, p_deadline date, p_weeks jsonb
) returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_model text;
  v_prompt text;
begin
  perform 1 from public.contracts
    where id = p_contract_id and user_id = p_user_id and status = 'draft'
    for update;
  -- Another tab may have changed the goal, the material or the roadmap: all of them clear these rows.
  select model, prompt_version into v_model, v_prompt
    from public.roadmap_weeks where contract_id = p_contract_id and user_id = p_user_id
    order by week_index limit 1;
  if not found then
    return false;
  end if;
  update public.contracts
    set deadline = p_deadline,
        goal = jsonb_set(goal, '{deadline}', to_jsonb(p_deadline::text))
    where id = p_contract_id and user_id = p_user_id and status = 'draft'
      and deadline = p_old_deadline and goal is not null;
  if not found then
    return false;
  end if;
  delete from public.roadmap_weeks where contract_id = p_contract_id;
  insert into public.roadmap_weeks (contract_id, user_id, week_index, objectives, model, prompt_version)
    select p_contract_id, p_user_id, w.ordinality - 1, w.value, v_model, v_prompt
    from jsonb_array_elements(p_weeks) with ordinality as w(value, ordinality);
  return true;
end
$$;

-- Only apps/api calls them.
revoke all on function public.save_schedule(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.extend_deadline(uuid, uuid, date, date, jsonb) from public, anon, authenticated;
grant execute on function public.save_schedule(uuid, uuid, jsonb, jsonb) to service_role;
grant execute on function public.extend_deadline(uuid, uuid, date, date, jsonb) to service_role;
