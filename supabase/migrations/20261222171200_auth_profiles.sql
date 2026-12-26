-- Profiles are created at sign-up (M5, rules-spec §18). The trigger function lives in schema
-- private, which clients cannot use (no security definer functions in public, M4 review).

create type public.locale as enum ('vi', 'en');
alter table public.profiles add column locale public.locale not null default 'vi';

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create function private.handle_new_user() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tz text := new.raw_user_meta_data ->> 'timezone';
  lang text := new.raw_user_meta_data ->> 'locale';
begin
  -- The browser's zone is a hint only; anything unknown becomes UTC (confirmed at setup).
  -- Same set core accepts (isValidTimezone): real zone names, no posix/ or right/ copies.
  if tz is null or length(tz) > 64 or tz !~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$'
     or tz like 'posix/%' or tz like 'right/%' or tz = 'Factory'
     or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  if lang is null or lang not in ('vi', 'en') then
    lang := 'vi';
  end if;
  insert into public.profiles (id, timezone, locale)
  values (new.id, tz, lang::public.locale)
  on conflict (id) do nothing;
  return new;
end
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Users who signed up before this trigger existed get a profile too.
insert into public.profiles (id, timezone)
select id, 'UTC' from auth.users
on conflict (id) do nothing;
