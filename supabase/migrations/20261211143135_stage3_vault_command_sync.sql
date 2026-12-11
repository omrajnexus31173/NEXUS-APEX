-- Stage 3/4: owner-private knowledge, vault metadata, command layouts and live sync.
create table if not exists public.knowledge_items (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check (char_length(title) between 1 and 180), body text not null default '' check (char_length(body) <= 50000),
 kind text not null default 'note' check (kind in ('note','bookmark','document','idea')),
 tags text[] not null default '{}', pinned boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists knowledge_items_owner_updated_idx on public.knowledge_items(user_id, updated_at desc);
alter table public.knowledge_items enable row level security;
drop policy if exists owner_all on public.knowledge_items;
create policy owner_all on public.knowledge_items for all to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

create table if not exists public.personal_vault_files (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 object_path text not null unique, file_name text not null check (char_length(file_name) between 1 and 255),
 content_type text not null default 'application/octet-stream', byte_size bigint not null check(byte_size >= 0),
 created_at timestamptz not null default now()
);
alter table public.personal_vault_files enable row level security;
drop policy if exists owner_all on public.personal_vault_files;
create policy owner_all on public.personal_vault_files for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

create table if not exists public.command_layouts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 widgets jsonb not null default '["today","tasks","wealth","timeline"]'::jsonb,
 updated_at timestamptz not null default now(),
 check(jsonb_typeof(widgets)='array' and jsonb_array_length(widgets)<=12)
);
alter table public.command_layouts enable row level security;
drop policy if exists owner_all on public.command_layouts;
create policy owner_all on public.command_layouts for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());

-- Private storage bucket. Object key starts with authenticated uid and policies prohibit cross-owner access.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('personal-vault','personal-vault',false,52428800,null)
on conflict(id) do update set public=false, file_size_limit=52428800;
drop policy if exists personal_vault_owner_select on storage.objects;
drop policy if exists personal_vault_owner_insert on storage.objects;
drop policy if exists personal_vault_owner_update on storage.objects;
drop policy if exists personal_vault_owner_delete on storage.objects;
create policy personal_vault_owner_select on storage.objects for select to authenticated using(bucket_id='personal-vault' and (storage.foldername(name))[1]=auth.uid()::text);
create policy personal_vault_owner_insert on storage.objects for insert to authenticated with check(bucket_id='personal-vault' and (storage.foldername(name))[1]=auth.uid()::text);
create policy personal_vault_owner_update on storage.objects for update to authenticated using(bucket_id='personal-vault' and (storage.foldername(name))[1]=auth.uid()::text) with check(bucket_id='personal-vault' and (storage.foldername(name))[1]=auth.uid()::text);
create policy personal_vault_owner_delete on storage.objects for delete to authenticated using(bucket_id='personal-vault' and (storage.foldername(name))[1]=auth.uid()::text);

do $$
declare t text;
begin
 foreach t in array array['knowledge_items','personal_vault_files','command_layouts','automation_rules','automation_runs','wealth_goals','wealth_goal_entries','notifications','tasks','projects','transactions','calendar_events','goals','notes','lectures','subjects','attendance_records','focus_sessions'] loop
   if to_regclass('public.'||t) is not null and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
     execute format('alter publication supabase_realtime add table public.%I',t);
   end if;
 end loop;
end $$;
