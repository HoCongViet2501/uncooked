-- Onboarding step 3 (M6b, plan §17): account proof, learning-log repo, material limits, and the
-- model and prompt behind AI output (CLAUDE.md rule 5).

alter table public.connections
  -- Code the user puts in the LeetCode About Me (ONB-06); cleared once verified.
  add column verification_code text,
  -- "owner/name" of the public learning-log repo for github_commit.
  add column repo text check (repo ~ '^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$'),
  add constraint connections_repo_only_github check (repo is null or provider = 'github');

alter table public.materials
  add column domains text[] not null default '{}',
  add column page_count integer check (page_count > 0),
  add column model text,
  add column prompt_version text;

alter table public.roadmap_weeks
  add column model text,
  add column prompt_version text;

-- 10 MB, as MATERIAL_LIMITS.MAX_BYTES in packages/config.
update storage.buckets
  set file_size_limit = 10485760, allowed_mime_types = array['application/pdf']
  where id = 'materials';
