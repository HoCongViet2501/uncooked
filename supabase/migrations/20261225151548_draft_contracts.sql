-- Onboarding writes to one draft contract per user (M6a, decisions 2026-12-25). Columns that
-- only signing (M7, step 8) fills may be empty while the contract is a draft.

alter table public.contracts
  alter column goal drop not null,
  alter column deadline drop not null,
  alter column commitment_sentence drop not null,
  alter column tasks_per_hour drop not null,
  alter column budget_min drop not null,
  alter column block_mode drop not null;

alter table public.contracts add constraint contracts_complete_unless_draft check (
  status = 'draft' or (
    goal is not null and deadline is not null and commitment_sentence is not null
    and tasks_per_hour is not null and budget_min is not null and block_mode is not null
  )
);

create unique index contracts_one_draft_per_user on public.contracts (user_id)
  where status = 'draft';
