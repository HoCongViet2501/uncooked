-- Contracts, schedules and day plans (plan §17, rules-spec §2–§3, §11, §12, §16).
-- Every user-data table carries user_id (FK to auth.users, cascade) for RLS; child rows of a
-- contract reference (contract_id, user_id) so they always belong to the contract's owner.

create type public.contract_status as enum ('draft', 'active', 'terminated', 'abandoned');
create type public.block_mode as enum ('blacklist', 'whitelist');
create type public.change_group as enum ('schedule', 'blocking');
create type public.change_kind as enum ('tighten', 'relax');
create type public.rest_kind as enum ('planned', 'sick');
create type public.rest_status as enum ('approved', 'cancelled');

-- "HH:mm" in 00:00–23:59; an end time may also be "24:00" (QUOTA-16, QUOTA-17).
create domain public.local_time as text
  check (value ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
create domain public.local_end_time as text
  check (value ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  timezone text not null,
  age_confirmed boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.contracts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  playbook_slug text not null,
  playbook_version integer not null check (playbook_version > 0),
  goal jsonb not null,
  level text,
  deadline date not null,
  commitment_sentence text not null,
  tasks_per_hour numeric not null check (tasks_per_hour > 0),
  budget_min integer not null check (budget_min >= 0),
  block_mode public.block_mode not null,
  current_streak integer not null default 0 check (current_streak >= 0),
  best_streak integer not null default 0 check (best_streak >= 0),
  status public.contract_status not null default 'draft',
  signed_at timestamptz,
  last_warning_sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  check (status = 'draft' or signed_at is not null)
);
create unique index contracts_one_active_per_user on public.contracts (user_id)
  where status = 'active';

create table public.schedule_windows (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  start_time public.local_time not null,
  end_time public.local_end_time not null,
  check (start_time < end_time),
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);
create index schedule_windows_contract on public.schedule_windows (contract_id);

create table public.protected_blocks (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  start_time public.local_time not null,
  end_time public.local_end_time not null,
  label text,
  check (start_time < end_time),
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);
create index protected_blocks_contract on public.protected_blocks (contract_id);

create table public.blocklists (
  contract_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  presets text[] not null default '{}',
  custom_domains text[] not null default '{}',
  whitelist text[] not null default '{}',
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);

-- CHG: ops is ChangeOp[] from packages/core; effective contract = base + due, unsuperseded ops.
create table public.contract_changes (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  ops jsonb not null,
  change_group public.change_group not null,
  kind public.change_kind not null,
  requested_at timestamptz not null,
  effective_at timestamptz not null,
  applied_at timestamptz,
  cancelled_at timestamptz,
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);
create index contract_changes_contract on public.contract_changes (contract_id, effective_at);

create table public.timezone_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  from_tz text not null,
  to_tz text not null,
  requested_at timestamptz not null,
  effective_at timestamptz not null
);
create index timezone_changes_user on public.timezone_changes (user_id, effective_at);

-- PLAN: per-day snapshot and the rollover state machine.
create table public.day_plans (
  contract_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  tz text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  windows jsonb not null default '[]',
  quota integer not null check (quota >= 0),
  quota_ref integer not null check (quota_ref >= 1),
  plan_after timestamptz,
  planned_at timestamptz,
  settled_at timestamptz,
  quota_met boolean,
  streak_after integer,
  primary key (contract_id, date),
  check (starts_at <= ends_at),
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);
create index day_plans_rollover on public.day_plans (ends_at) where settled_at is null;
create index day_plans_planning on public.day_plans (plan_after) where planned_at is null;
create index day_plans_user on public.day_plans (user_id);

create table public.rest_days (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  kind public.rest_kind not null,
  status public.rest_status not null default 'approved',
  requested_at timestamptz not null,
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);
create unique index rest_days_one_approved_per_date on public.rest_days (contract_id, date)
  where status = 'approved';
