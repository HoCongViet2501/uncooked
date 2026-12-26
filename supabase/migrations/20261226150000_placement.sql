-- Onboarding step 4 (M6c, ONB-07 to ONB-10): when a placement started and which model and prompt
-- wrote it (CLAUDE.md rule 5; null for LeetCode statistics). `items` keeps the answers, so clients
-- still have no access.
alter table public.assessments
  add column started_at timestamptz not null default now(),
  add column model text,
  add column prompt_version text;

create unique index assessments_one_placement on public.assessments (contract_id)
  where kind = 'placement';

-- LEVELS in packages/core.
alter table public.contracts
  add constraint contracts_level_check check (level in ('beginner', 'intermediate', 'advanced'));
