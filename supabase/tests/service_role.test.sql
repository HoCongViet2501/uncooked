-- A new hosted project gives the API roles nothing by itself (Supabase changelog 45329), so the
-- migrations have to grant what the API needs.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select ok(
  has_table_privilege('service_role', format('public.%I', tablename), 'select')
    and has_table_privilege('service_role', format('public.%I', tablename), 'insert')
    and has_table_privilege('service_role', format('public.%I', tablename), 'update')
    and has_table_privilege('service_role', format('public.%I', tablename), 'delete'),
  tablename || ': the API can read and write it')
from pg_tables where schemaname = 'public' order by tablename;

create table public.later (id integer);
select ok(bool_and(has_table_privilege('service_role', 'public.later', p)), 'also a table that a later migration adds')
from unnest(array['select', 'insert', 'update', 'delete']) as p;
select ok(not has_table_privilege('authenticated', 'public.later', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'public.later', 'select, insert, update, delete'),
  'which stays closed to clients');

-- Helpers inside a function run with the rights of the caller too; trigger functions do not.
select ok(has_function_privilege('service_role', p.oid, 'execute'), p.proname || ': the API can call it')
from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype <> 'trigger'::regtype
order by p.proname;

select * from finish();
rollback;
