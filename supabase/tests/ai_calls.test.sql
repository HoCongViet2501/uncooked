begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000000', 'a1c00000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'one@calls.local', '{}'),
  ('00000000-0000-0000-0000-000000000000', 'a1c00000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'two@calls.local', '{}');
create function pg_temp.take(p_user integer, p_day date) returns boolean language sql as $$
  select public.take_ai_call(('a1c00000-0000-4000-8000-00000000000' || p_user)::uuid, p_day, 2) $$;
grant execute on function pg_temp.take(integer, date) to service_role;

set local role service_role;
select is(pg_temp.take(1, '2040-01-01'), true, 'ONB-18: the first call');
select is(pg_temp.take(1, '2040-01-01'), true, 'ONB-18: the last call of the day');
select is(pg_temp.take(1, '2040-01-01'), false, 'ONB-18: one too many');
select is(pg_temp.take(2, '2040-01-01'), true, 'ONB-18: others have their own count');
select is(pg_temp.take(1, '2040-01-02'), true, 'ONB-18: the next day starts at zero');
reset role;
select is((select string_agg(day::text || ' ' || calls, ', ' order by user_id) from public.ai_calls where user_id::text like 'a1c00000-%'),
  '2040-01-02 1, 2040-01-01 1', 'old days go, a refused call is not counted');

select is(has_table_privilege(r, 'public.ai_calls', 'insert, update, delete')
  or has_function_privilege(r, 'public.take_ai_call(uuid, date, integer)', 'execute'), false, r || ' cannot change the count')
  from unnest(array['anon', 'authenticated']) r;
select is((select relrowsecurity from pg_class where oid = 'public.ai_calls'::regclass), true, 'row level security is on');

select * from finish();
rollback;
