-- Sorter V28 Online-5. Run once in the SAME Supabase project, as project admin.
-- Adds a private bucket and isolated backup metadata. Does not change sorter_workspaces.
begin;
create table if not exists public.sorter_backup_heads (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 latest jsonb not null,
 previous jsonb
);
alter table public.sorter_backup_heads enable row level security;
revoke all on public.sorter_backup_heads from public, anon, authenticated;
grant select on public.sorter_backup_heads to authenticated;
drop policy if exists sorter_backup_read_own on public.sorter_backup_heads;
create policy sorter_backup_read_own on public.sorter_backup_heads for select to authenticated using (owner_id=(select auth.uid()));
-- Queue abandoned old versions until Storage API deletion succeeds.
create table if not exists public.sorter_backup_retired (
 owner_id uuid not null references auth.users(id) on delete cascade,
 object_path text not null,
 cleaned_at timestamptz,
 primary key(owner_id, object_path)
);
alter table public.sorter_backup_retired add column if not exists cleaned_at timestamptz;
alter table public.sorter_backup_retired enable row level security;
revoke all on public.sorter_backup_retired from public, anon, authenticated;
grant select on public.sorter_backup_retired to authenticated;
grant update(cleaned_at) on public.sorter_backup_retired to authenticated;
drop policy if exists sorter_backup_retired_read on public.sorter_backup_retired;
create policy sorter_backup_retired_read on public.sorter_backup_retired for select to authenticated using (owner_id=(select auth.uid()));
drop policy if exists sorter_backup_retired_ack on public.sorter_backup_retired;
create policy sorter_backup_retired_ack on public.sorter_backup_retired for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('sorter-recovery-v1','sorter-recovery-v1',false,50000000,array['application/gzip'])
on conflict (id) do nothing;
-- Fail closed if a conflicting bucket existed.
do $$ begin
 if exists (select 1 from storage.buckets where id='sorter-recovery-v1' and public) then
  raise exception 'Existing recovery bucket is public. Stop and review before running setup.';
 end if;
end $$;

-- Restrictive policies protect this bucket even if an earlier permissive policy
-- on storage.objects covers other buckets. Anonymous and cross-owner access denied.
drop policy if exists sorter_recovery_scope_guard on storage.objects;
create policy sorter_recovery_scope_guard on storage.objects as restrictive for all to public
using (bucket_id <> 'sorter-recovery-v1' or (auth.uid() is not null and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.sorter\.gz$')))
with check (bucket_id <> 'sorter-recovery-v1' or (auth.uid() is not null and name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.sorter\.gz$')));
drop policy if exists sorter_recovery_no_update on storage.objects;
create policy sorter_recovery_no_update on storage.objects as restrictive for update to public
using (bucket_id <> 'sorter-recovery-v1') with check (bucket_id <> 'sorter-recovery-v1');
-- Security definer avoids changing unrelated buckets' anonymous DELETE permissions.
create or replace function public.sorter_can_delete_recovery(p_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.sorter_backup_retired r
 where r.owner_id=auth.uid() and r.object_path=p_path);
$$;
revoke all on function public.sorter_can_delete_recovery(text) from public;
grant execute on function public.sorter_can_delete_recovery(text) to anon, authenticated;
drop policy if exists sorter_recovery_delete_guard on storage.objects;
create policy sorter_recovery_delete_guard on storage.objects as restrictive for delete to public
using (bucket_id <> 'sorter-recovery-v1' or public.sorter_can_delete_recovery(name));
drop policy if exists sorter_recovery_insert on storage.objects;
create policy sorter_recovery_insert on storage.objects for insert to authenticated
with check (bucket_id='sorter-recovery-v1' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists sorter_recovery_select on storage.objects;
create policy sorter_recovery_select on storage.objects for select to authenticated
using (bucket_id='sorter-recovery-v1' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists sorter_recovery_delete on storage.objects;
create policy sorter_recovery_delete on storage.objects for delete to authenticated
using (bucket_id='sorter-recovery-v1' and (storage.foldername(name))[1]=(select auth.uid())::text);

-- A single atomic compare-and-swap: upload immutable file first, then commit head.
-- Serialize commits per owner even before the first head exists. Server clock.
create or replace function public.sorter_commit_backup(
 p_expected uuid,p_id uuid,p_hash text,p_size bigint,p_raw_size bigint
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid := auth.uid();
 h public.sorter_backup_heads%rowtype;
 path text;
 item jsonb;
begin
 if u is null or p_id is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
    or p_size is null or p_size <= 0 or p_size > 50000000
    or p_raw_size is null or p_raw_size <= 0 or p_raw_size > 100000000 then
  raise exception 'Invalid backup metadata' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text, 582019));
 select * into h from public.sorter_backup_heads where owner_id=u;
 path := u::text || '/' || p_id::text || '.sorter.gz';
 -- Idempotent replay after an uncertain network response.
 if (h.latest->>'id')::uuid=p_id and h.latest->>'hash'=p_hash then
  return pg_catalog.jsonb_build_object('latest',h.latest,'previous',h.previous);
 end if;
 if (h.latest->>'id')::uuid is distinct from p_expected then
  raise exception 'Backup changed on another device' using errcode='PT409';
 end if;
 if p_id=p_expected or p_id=(h.previous->>'id')::uuid or exists
 (select 1 from public.sorter_backup_retired where owner_id=u and object_path=path) then
  raise exception 'Backup version cannot be reused' using errcode='22023';
 end if;
 if not exists (select 1 from storage.objects o where o.bucket_id='sorter-recovery-v1'
     and o.name=path and (o.metadata->>'size')::bigint=p_size) then
  raise exception 'Backup file missing or incomplete' using errcode='22023';
 end if;
 item:=pg_catalog.jsonb_build_object('id',p_id,'hash',p_hash,'size',p_size,'rawSize',p_raw_size,'savedAt',pg_catalog.clock_timestamp());
 if h.previous is not null then
  insert into public.sorter_backup_retired(owner_id,object_path)
  values(u,u::text || '/' || (h.previous->>'id') || '.sorter.gz') on conflict do nothing;
 end if;
 insert into public.sorter_backup_heads(owner_id,latest,previous) values(u,item,h.latest)
 on conflict(owner_id) do update set latest=excluded.latest,previous=excluded.previous;
 return pg_catalog.jsonb_build_object('latest',item,'previous',h.latest);
end $$;
revoke all on function public.sorter_commit_backup(uuid,uuid,text,bigint,bigint) from public, anon;
grant execute on function public.sorter_commit_backup(uuid,uuid,text,bigint,bigint) to authenticated;
-- Discard a staged file ONLY when a serialized server check proves it is not
-- either committed version. Tombstone prevents an in-flight commit from using it.
create or replace function public.sorter_discard_stage(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); h public.sorter_backup_heads%rowtype;
begin
 if u is null or p_id is null then raise exception 'Invalid stage' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,582019));
 select * into h from public.sorter_backup_heads where owner_id=u;
 if p_id=(h.latest->>'id')::uuid or p_id=(h.previous->>'id')::uuid then return false; end if;
 insert into public.sorter_backup_retired(owner_id,object_path)
 values(u,u::text || '/' || p_id::text || '.sorter.gz') on conflict do nothing;
 return true;
end $$;
revoke all on function public.sorter_discard_stage(uuid) from public, anon;
grant execute on function public.sorter_discard_stage(uuid) to authenticated;
commit;
