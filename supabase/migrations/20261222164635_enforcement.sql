-- Emergency unlocks, lockdowns, discipline, devices, usage, notifications and reports
-- (plan §17, rules-spec §6–§9, §13, §17).

create type public.unlock_kind as enum ('emergency');
create type public.unlock_status as enum ('pending', 'granted', 'expired');
create type public.lockdown_kind as enum ('bankrupt', 'voluntary');
create type public.discipline_kind as enum ('bankruptcy', 'emergency_unlock', 'abandoned', 'sick_day');
create type public.device_kind as enum ('extension');
create type public.notification_status as enum ('pending', 'sent', 'failed', 'suppressed');

create table public.unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.unlock_kind not null default 'emergency',
  status public.unlock_status not null default 'pending',
  requested_at timestamptz not null,
  eligible_at timestamptz not null,
  granted_at timestamptz,
  expires_at timestamptz,
  check ((granted_at is null) = (expires_at is null)),
  check (eligible_at >= requested_at)
);
create index unlocks_user on public.unlocks (user_id, requested_at);

create table public.lockdowns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.lockdown_kind not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);
create index lockdowns_user on public.lockdowns (user_id, ends_at);

create table public.discipline_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.discipline_kind not null,
  ref_id uuid,
  at timestamptz not null
);
create index discipline_records_user on public.discipline_records (user_id, at);

-- The uninstall token is single-use and stored only as a SHA-256 hash (plan §20, EXIT-05).
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.device_kind not null default 'extension',
  last_heartbeat_at timestamptz,
  uninstall_token_hash text unique,
  incognito_allowed boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  distraction_minutes integer not null default 0 check (distraction_minutes >= 0),
  budget_used_min integer not null default 0 check (budget_used_min >= 0),
  primary key (user_id, date)
);

-- Outbox. kind is a core event type (e.g. LAST_WARNING, REMIND_START); dedupe_key is the
-- event key of due signals (rules-spec §0).
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  contract_id uuid,
  kind text not null,
  dedupe_key text,
  channel text not null,
  payload jsonb not null default '{}',
  status public.notification_status not null default 'pending',
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  -- Set only for LAST_WARNING, so a plain unique constraint means one per contract (EXIT-06)
  -- and works as an ON CONFLICT target.
  last_warning_contract_id uuid generated always as
    (case when kind = 'LAST_WARNING' then contract_id end) stored,
  check (kind <> 'LAST_WARNING' or contract_id is not null),
  -- NULL dedupe keys stay distinct, so only keyed due signals are deduplicated.
  unique (user_id, kind, dedupe_key),
  unique (last_warning_contract_id),
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);
create index notifications_user on public.notifications (user_id, created_at);
create index notifications_pending on public.notifications (created_at) where status = 'pending';

create table public.weekly_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  stats jsonb not null,
  forecast jsonb,
  message text,
  unique (user_id, week_start)
);
