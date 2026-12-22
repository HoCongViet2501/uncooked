-- Tasks, quizzes, submissions, sessions, violations, debt ledger and appeals
-- (plan §17, rules-spec §0, §4–§5, §10, §14).

create type public.task_status as enum
  ('scheduled', 'active', 'submitted', 'passed', 'failed', 'cancelled');
create type public.cancel_reason as enum ('sick', 'bankrupt', 'appeal');
create type public.difficulty as enum ('easy', 'medium', 'hard');
create type public.verdict as enum ('pass', 'fail');
create type public.ledger_reason as enum ('unfinished', 'failed', 'paid', 'bankrupt', 'appeal');
create type public.violation_kind as enum ('off_task', 'late_start', 'heartbeat_gap');
create type public.appeal_result as enum ('won', 'lost');

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  window_id uuid,
  task_type text not null,
  candidate_id text,
  title text not null,
  why text,
  instructions jsonb not null default '[]',
  timebox_min integer not null check (timebox_min > 0),
  difficulty public.difficulty,
  acceptance jsonb not null default '[]',
  verify jsonb not null default '[]',
  status public.task_status not null default 'scheduled',
  attempts integer not null default 0 check (attempts >= 0),
  quiz_version integer not null default 0 check (quiz_version >= 0),
  is_debt boolean not null default false,
  debt_since date,
  origin_task_id uuid,
  cancel_reason public.cancel_reason,
  allowed_domains text[] not null default '{}',
  session_code text,
  started_at timestamptz,
  due_at timestamptz,
  passed_at timestamptz,
  created_at timestamptz not null default now(),
  model text,
  prompt_version text,
  unique (id, user_id),
  check (not is_debt or debt_since is not null),
  check ((status = 'cancelled') = (cancel_reason is not null)),
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade,
  foreign key (origin_task_id, user_id) references public.tasks (id, user_id) on delete cascade
);
create index tasks_contract_date on public.tasks (contract_id, date);
create index tasks_origin on public.tasks (origin_task_id) where origin_task_id is not null;
create index tasks_open_debt on public.tasks (user_id, debt_since, created_at)
  where is_debt and status not in ('passed', 'failed', 'cancelled');

-- Answers live here and never reach a client (CLAUDE.md rule 6).
create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  version integer not null check (version > 0),
  items jsonb not null,
  answers jsonb,
  score numeric,
  passed boolean,
  created_at timestamptz not null default now(),
  unique (task_id, version),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  attempt_no integer not null check (attempt_no > 0),
  kind text,
  payload jsonb,
  storage_path text,
  submitted_at timestamptz not null,
  verdict public.verdict,
  verdict_at timestamptz,
  score numeric,
  feedback text,
  -- Verifier that decided a failing verdict (ATT-04, APL-03).
  verifier text,
  unique (task_id, attempt_no),
  unique (id, user_id),
  check ((verdict is null) = (verdict_at is null)),
  -- Files live in the private "submissions" bucket under <user_id>/ (plan §20).
  check (storage_path is null or storage_path like user_id::text || '/%'),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);
create index submissions_user on public.submissions (user_id);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz,
  violation_count integer not null default 0 check (violation_count >= 0),
  overtime_at timestamptz,
  unique (id, user_id),
  check (ended_at is null or ended_at >= started_at),
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);
create index sessions_task on public.sessions (task_id);
create index sessions_user on public.sessions (user_id);

-- Stores the domain only, never a full URL (CLAUDE.md rule 9).
create table public.violations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid,
  kind public.violation_kind not null,
  domain text,
  window_date date,
  window_id uuid,
  gap_started_at timestamptz,
  at timestamptz not null,
  -- Each kind fills exactly its own columns, so plain unique constraints (usable as ON CONFLICT
  -- targets by PostgREST upserts) give "once per window" and "once per gap".
  check ((kind = 'late_start') = (window_date is not null and window_id is not null)),
  check (kind = 'late_start' or (window_date is null and window_id is null)),
  check ((kind = 'heartbeat_gap') = (gap_started_at is not null)),
  check (kind <> 'off_task' or (session_id is not null and domain is not null)),
  unique (user_id, window_date, window_id),
  unique (user_id, gap_started_at),
  foreign key (session_id, user_id) references public.sessions (id, user_id) on delete cascade
);
create index violations_session on public.violations (session_id) where session_id is not null;
create index violations_user on public.violations (user_id, at);

-- Audit log; the sum of deltas equals the number of open debt tasks (DEBT-08).
create table public.debt_ledger (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid,
  delta integer not null check (delta in (-1, 1)),
  reason public.ledger_reason not null,
  at timestamptz not null,
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade,
  foreign key (task_id, user_id) references public.tasks (id, user_id) on delete cascade
);
create index debt_ledger_user on public.debt_ledger (user_id);
create index debt_ledger_task on public.debt_ledger (task_id) where task_id is not null;

create table public.appeals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  submission_id uuid not null unique,
  requested_at timestamptz not null,
  result public.appeal_result,
  resolved_at timestamptz,
  check ((result is null) = (resolved_at is null)),
  foreign key (submission_id, user_id) references public.submissions (id, user_id) on delete cascade
);
