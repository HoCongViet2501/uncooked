-- Files of an account that gets deleted, and files that nothing points to (rules-spec §28).

create function public.user_files(p_user_id uuid, p_limit integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('bucket', f.bucket_id, 'path', f.name)), '[]')
  from (select o.bucket_id, o.name from storage.objects o
    where o.bucket_id in ('materials', 'submissions') and o.name like p_user_id::text || '/%'
    limit p_limit) f;
$$;

-- ACC-04. Rows go with their user, so the files of a deleted account are among them.
create function public.orphan_files(p_before timestamptz, p_limit integer) returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('bucket', f.bucket_id, 'path', f.name)), '[]')
  from (select o.bucket_id, o.name from storage.objects o
    where o.bucket_id in ('materials', 'submissions') and o.created_at < p_before
      and not exists (select 1 from public.materials m where o.bucket_id = 'materials' and m.storage_path = o.name)
      and not exists (select 1 from public.submissions s where o.bucket_id = 'submissions' and s.storage_path = o.name)
    order by o.created_at limit p_limit) f;
$$;

revoke all on function public.user_files(uuid, integer) from public, anon, authenticated;
revoke all on function public.orphan_files(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.user_files(uuid, integer) to service_role;
grant execute on function public.orphan_files(timestamptz, integer) to service_role;
