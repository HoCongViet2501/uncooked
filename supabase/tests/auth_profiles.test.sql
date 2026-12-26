-- Profiles are created at sign-up by private.handle_new_user (M5, PROF-02, rules-spec §18).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'tz@test.local', '{"timezone": "Asia/Tokyo", "locale": "en"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'none@test.local', '{}'),
  ('00000000-0000-0000-0000-0000000000a3', 'junk@test.local', '{"timezone": "Mars/Olympus", "locale": "fr"}'),
  ('00000000-0000-0000-0000-0000000000a4', 'sql@test.local', jsonb_build_object('timezone', repeat('x', 500) || ''');drop table public.tasks;--'));

select is((select timezone from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'Asia/Tokyo', 'a valid sign-up timezone is kept');
select is((select locale::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'en', 'a valid sign-up locale is kept');
select is((select timezone from public.profiles where id = '00000000-0000-0000-0000-0000000000a2'), 'UTC', 'no timezone gives UTC');
select is((select locale::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a2'), 'vi', 'locale defaults to vi');
select is((select timezone from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), 'UTC', 'an unknown timezone gives UTC');
select is((select locale::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), 'vi', 'an unknown locale gives vi');
select is((select timezone from public.profiles where id = '00000000-0000-0000-0000-0000000000a4'), 'UTC', 'a hostile timezone gives UTC');
select has_table('public', 'tasks', 'the hostile value did not run as SQL');
select is((select age_confirmed from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), false, 'age is not confirmed at sign-up (PROF-01)');

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a5', 'posix@test.local', '{"timezone": "posix/Asia/Tokyo"}'),
  ('00000000-0000-0000-0000-0000000000a6', 'factory@test.local', '{"timezone": "Factory"}');
select is((select timezone from public.profiles where id = '00000000-0000-0000-0000-0000000000a5'), 'UTC', 'posix/* zones give UTC (core rejects them)');
select is((select timezone from public.profiles where id = '00000000-0000-0000-0000-0000000000a6'), 'UTC', 'Factory gives UTC (core rejects it)');
select is((select count(*)::int from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id)), 0,
  'every user has a profile (backfill for users created before the trigger)');

select has_function('private', 'handle_new_user', 'the trigger function lives in schema private');
select is(has_schema_privilege('authenticated', 'private', 'usage'), false, 'clients cannot use schema private');
select is(has_function_privilege('authenticated', 'private.handle_new_user()', 'execute'), false, 'clients cannot call it');

select * from finish();
rollback;
