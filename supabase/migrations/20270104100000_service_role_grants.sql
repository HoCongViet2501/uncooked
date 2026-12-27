-- Hosted projects made since 2026-05-30 grant nothing on new tables, not even to service_role
-- (Supabase changelog 45329). The API is the only writer and works with that role, so it gets what it
-- needs here instead of relying on the settings of the project. anon and authenticated stay as they
-- are (20261222164744_security.sql). Functions are granted one by one where they are made.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to service_role;
