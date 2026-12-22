-- Row level security, privileges and storage (CLAUDE.md rules 6–7, plan §20, decisions 2026-12-22).
-- Clients (anon key + user JWT) may only read their own rows. Every write goes through the API
-- with the service role, which bypasses RLS, so core applies the rules. quizzes and assessments
-- hold answers and are not readable by clients at all.

-- 1. RLS on every table.
alter table public.profiles enable row level security;
alter table public.contracts enable row level security;
alter table public.schedule_windows enable row level security;
alter table public.protected_blocks enable row level security;
alter table public.blocklists enable row level security;
alter table public.contract_changes enable row level security;
alter table public.timezone_changes enable row level security;
alter table public.day_plans enable row level security;
alter table public.rest_days enable row level security;
alter table public.tasks enable row level security;
alter table public.submissions enable row level security;
alter table public.sessions enable row level security;
alter table public.violations enable row level security;
alter table public.debt_ledger enable row level security;
alter table public.appeals enable row level security;
alter table public.unlocks enable row level security;
alter table public.lockdowns enable row level security;
alter table public.discipline_records enable row level security;
alter table public.devices enable row level security;
alter table public.usage_daily enable row level security;
alter table public.notifications enable row level security;
alter table public.weekly_reports enable row level security;
alter table public.connections enable row level security;
alter table public.materials enable row level security;
alter table public.roadmap_weeks enable row level security;
alter table public.quizzes enable row level security;
alter table public.assessments enable row level security;

-- 2. Privileges: anon gets nothing; authenticated gets select only. Default privileges are
--    revoked too, so a future table is closed until a migration grants it explicitly.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
-- Functions get EXECUTE for PUBLIC by default; only a global default can remove that.
alter default privileges for role postgres revoke execute on functions from public;

grant select on public.profiles, public.contracts, public.schedule_windows, public.protected_blocks, public.blocklists, public.contract_changes, public.timezone_changes, public.day_plans, public.rest_days, public.tasks, public.submissions, public.sessions, public.violations, public.debt_ledger, public.appeals, public.unlocks, public.lockdowns, public.discipline_records, public.devices, public.usage_daily, public.notifications, public.weekly_reports, public.connections, public.materials, public.roadmap_weeks to authenticated;

-- 3. Owners read their own rows.
create policy "owner reads" on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "owner reads" on public.contracts for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.schedule_windows for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.protected_blocks for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.blocklists for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.contract_changes for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.timezone_changes for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.day_plans for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.rest_days for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.tasks for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.submissions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.violations for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.debt_ledger for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.appeals for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.unlocks for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.lockdowns for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.discipline_records for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.devices for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.usage_daily for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.weekly_reports for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.connections for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.materials for select to authenticated
  using (user_id = (select auth.uid()));
create policy "owner reads" on public.roadmap_weeks for select to authenticated
  using (user_id = (select auth.uid()));

-- 4. Storage: private buckets, files under <user_id>/. Clients read their own folder; uploads
--    use signed upload URLs issued by the API, so there is no insert policy.
insert into storage.buckets (id, name, public)
values ('materials', 'materials', false), ('submissions', 'submissions', false)
on conflict (id) do update set public = false;

create policy "owner reads own files" on storage.objects for select to authenticated
  using (
    bucket_id in ('materials', 'submissions')
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name !~ '(^|/)\.\.(/|$)'
  );
