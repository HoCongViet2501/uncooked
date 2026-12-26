-- Onboarding steps 7 and 8 (M7b, ONB-14 to ONB-17). As in M7a, these functions only store what
-- packages/core accepted, lock the draft first and return false if it is gone or not the caller's.

create function public.save_blocklist(
  p_user_id uuid, p_contract_id uuid, p_block_mode public.block_mode,
  p_presets text[], p_custom text[], p_whitelist text[]
) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.contracts set block_mode = p_block_mode
    where id = p_contract_id and user_id = p_user_id and status = 'draft';
  if not found then
    return false;
  end if;
  insert into public.blocklists (contract_id, user_id, presets, custom_domains, whitelist)
    values (p_contract_id, p_user_id, p_presets, p_custom, p_whitelist)
    on conflict (contract_id) do update
      set presets = excluded.presets, custom_domains = excluded.custom_domains,
          whitelist = excluded.whitelist;
  return true;
end
$$;

-- ONB-07: removes the placement test, and with p_roadmap also the roadmap. A request that started
-- before signing may end after it, so a signed contract must keep both.
create function public.clear_derived(p_user_id uuid, p_contract_id uuid, p_roadmap boolean)
returns boolean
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
  delete from public.assessments where contract_id = p_contract_id and kind = 'placement';
  if p_roadmap then
    delete from public.roadmap_weeks where contract_id = p_contract_id;
  end if;
  return true;
end
$$;

-- ONB-05: replaces the roadmap of a draft. p_weeks: objectives in week order.
create function public.save_roadmap(
  p_user_id uuid, p_contract_id uuid, p_weeks jsonb, p_model text, p_prompt text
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
  delete from public.roadmap_weeks where contract_id = p_contract_id;
  insert into public.roadmap_weeks (contract_id, user_id, week_index, objectives, model, prompt_version)
    select p_contract_id, p_user_id, w.ordinality - 1, w.value, p_model, p_prompt
    from jsonb_array_elements(p_weeks) with ordinality as w(value, ordinality);
  return true;
end
$$;

-- p_read: what the summary was built from {deadline, windowIds, blockMode, presets, custom,
-- whitelist}. If another tab changed any of it meanwhile, nothing is signed. A changed goal or
-- material shows as a cleared roadmap, a changed account as a missing placement (ONB-07).
create function public.sign_contract(
  p_user_id uuid, p_contract_id uuid, p_read jsonb, p_terms jsonb, p_weeks jsonb, p_day jsonb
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
      and deadline = (p_read ->> 'deadline')::date
      and block_mode = (p_read ->> 'blockMode')::public.block_mode
    for update;
  if not found then
    return false;
  end if;
  if (select coalesce(jsonb_agg(w.id::text order by w.id::text), '[]')
        from public.schedule_windows w where w.contract_id = p_contract_id)
     is distinct from
     (select coalesce(jsonb_agg(i.value order by i.value), '[]')
        from jsonb_array_elements_text(p_read -> 'windowIds') as i(value)) then
    return false;
  end if;
  perform 1 from public.blocklists
    where contract_id = p_contract_id and to_jsonb(presets) = p_read -> 'presets'
      and to_jsonb(custom_domains) = p_read -> 'custom'
      and to_jsonb(whitelist) = p_read -> 'whitelist';
  if not found then
    return false;
  end if;
  perform 1 from public.assessments
    where contract_id = p_contract_id and kind = 'placement'
      and result ->> 'level' = p_terms ->> 'level';
  if not found then
    return false;
  end if;
  select model, prompt_version into v_model, v_prompt
    from public.roadmap_weeks where contract_id = p_contract_id order by week_index limit 1;
  if not found then
    return false;
  end if;

  update public.contracts
    set status = 'active',
        signed_at = (p_terms ->> 'signedAt')::timestamptz,
        level = p_terms ->> 'level',
        commitment_sentence = p_terms ->> 'sentence',
        tasks_per_hour = (p_terms ->> 'tasksPerHour')::numeric,
        budget_min = (p_terms ->> 'budgetMin')::integer
    where id = p_contract_id;
  delete from public.roadmap_weeks where contract_id = p_contract_id;
  insert into public.roadmap_weeks (contract_id, user_id, week_index, objectives, model, prompt_version)
    select p_contract_id, p_user_id, w.ordinality - 1, w.value, v_model, v_prompt
    from jsonb_array_elements(p_weeks) with ordinality as w(value, ordinality);
  insert into public.day_plans (contract_id, user_id, date, tz, starts_at, ends_at, windows, quota, quota_ref, plan_after)
    select p_contract_id, p_user_id, d.date, d.tz, d."startsAt", d."endsAt", d.windows, d.quota, d."quotaRef", d."planAfter"
    from jsonb_to_record(p_day) as d(date date, tz text, "startsAt" timestamptz, "endsAt" timestamptz,
      windows jsonb, quota integer, "quotaRef" integer, "planAfter" timestamptz);
  return true;
end
$$;

-- Only apps/api calls them.
revoke all on function public.save_blocklist(uuid, uuid, public.block_mode, text[], text[], text[]) from public, anon, authenticated;
revoke all on function public.clear_derived(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.save_roadmap(uuid, uuid, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.clear_derived(uuid, uuid, boolean) to service_role;
grant execute on function public.save_roadmap(uuid, uuid, jsonb, text, text) to service_role;
revoke all on function public.sign_contract(uuid, uuid, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.save_blocklist(uuid, uuid, public.block_mode, text[], text[], text[]) to service_role;
grant execute on function public.sign_contract(uuid, uuid, jsonb, jsonb, jsonb, jsonb) to service_role;
