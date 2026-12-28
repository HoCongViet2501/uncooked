-- ONB-18: how many AI calls a user made in onboarding on a day (UTC). Old rows are of no use and go
-- with the next call.
create table public.ai_calls (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  calls integer not null check (calls > 0),
  primary key (user_id, day)
);
alter table public.ai_calls enable row level security;
revoke all on public.ai_calls from anon, authenticated;
grant select on public.ai_calls to authenticated;
create policy "owner reads" on public.ai_calls for select to authenticated using (user_id = (select auth.uid()));

-- Counts one more call. False, and nothing is counted, if the limit is reached.
create function public.take_ai_call(p_user_id uuid, p_day date, p_limit integer) returns boolean
language plpgsql
set search_path = ''
as $$
begin
  delete from public.ai_calls where user_id = p_user_id and day < p_day;
  insert into public.ai_calls as a (user_id, day, calls) values (p_user_id, p_day, 1)
    on conflict (user_id, day) do update set calls = a.calls + 1 where a.calls < p_limit;
  return found;
end
$$;
revoke all on function public.take_ai_call(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.take_ai_call(uuid, date, integer) to service_role;
