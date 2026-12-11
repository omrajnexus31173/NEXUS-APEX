alter table public.profiles
  add column if not exists full_name text not null default '',
  add column if not exists bio text not null default '',
  add column if not exists date_of_birth date,
  add column if not exists location text not null default '',
  add column if not exists education text not null default '',
  add column if not exists occupation text not null default '',
  add column if not exists skills text[] not null default '{}',
  add column if not exists interests text[] not null default '{}',
  add column if not exists preferences jsonb not null default '{}'::jsonb;

-- The existing profiles RLS policy remains owner-scoped by id = auth.uid().
create index if not exists profiles_updated_at_idx on public.profiles(updated_at desc);
