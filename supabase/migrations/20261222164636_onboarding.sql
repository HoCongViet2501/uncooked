-- Onboarding: account connections, uploaded materials, roadmap and placement (plan §7, §17).

create type public.connection_provider as enum ('leetcode', 'github', 'codeforces');

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider public.connection_provider not null,
  external_username text not null,
  verified_at timestamptz,
  unique (user_id, provider)
);

-- Files live in the private "materials" bucket under <user_id>/ (plan §20).
create table public.materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  contract_id uuid,
  storage_path text not null,
  title text not null,
  extracted_outline jsonb,
  created_at timestamptz not null default now(),
  check (storage_path like user_id::text || '/%'),
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);

create table public.roadmap_weeks (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  week_index integer not null check (week_index >= 0),
  objectives jsonb not null,
  status text not null default 'planned',
  unique (contract_id, week_index),
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);

-- Placement items may contain answers, so clients get no access (like quizzes).
create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  items jsonb not null,
  result jsonb,
  created_at timestamptz not null default now(),
  foreign key (contract_id, user_id) references public.contracts (id, user_id) on delete cascade
);
