-- Stage 1: owner-scoped focus sessions and personal challenges.
create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Focus session' check (char_length(label) between 1 and 120),
  duration_seconds integer not null check (duration_seconds between 60 and 14400),
  completed_seconds integer not null check (completed_seconds between 0 and duration_seconds),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  linked_type text check (linked_type is null or linked_type in ('subject','project','task')),
  linked_id uuid,
  created_at timestamptz not null default now(),
  check (ended_at >= started_at)
);
create index if not exists focus_sessions_owner_started_idx on public.focus_sessions(user_id, started_at desc);
alter table public.focus_sessions enable row level security;
drop policy if exists owner_all on public.focus_sessions;
create policy owner_all on public.focus_sessions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Enforce ownership of any linked record as well as ownership of the session.
create or replace function public.validate_focus_session_link() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.linked_id is not null then
    if new.linked_type = 'subject' and not exists (select 1 from public.subjects where id = new.linked_id and user_id = new.user_id) then raise exception 'Linked subject is unavailable'; end if;
    if new.linked_type = 'project' and not exists (select 1 from public.projects where id = new.linked_id and user_id = new.user_id) then raise exception 'Linked project is unavailable'; end if;
    if new.linked_type = 'task' and not exists (select 1 from public.tasks where id = new.linked_id and user_id = new.user_id) then raise exception 'Linked task is unavailable'; end if;
    if new.linked_type is null then raise exception 'Linked type is required'; end if;
  end if;
  return new;
end; $$;
drop trigger if exists focus_session_link_owner_check on public.focus_sessions;
create trigger focus_session_link_owner_check before insert or update on public.focus_sessions for each row execute function public.validate_focus_session_link();

create table if not exists public.personal_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  description text not null default '' check (char_length(description) <= 500),
  duration_days integer not null check (duration_days between 1 and 365),
  starts_on date not null default current_date,
  target_per_day integer not null default 1 check (target_per_day between 1 and 100),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index if not exists personal_challenges_owner_date_idx on public.personal_challenges(user_id, starts_on desc);
alter table public.personal_challenges enable row level security;
drop policy if exists owner_all on public.personal_challenges;
create policy owner_all on public.personal_challenges for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.challenge_checkins (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  checked_on date not null,
  progress integer not null default 1 check (progress between 1 and 100),
  note text not null default '' check (char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (challenge_id, checked_on),
  foreign key (challenge_id, user_id) references public.personal_challenges(id, user_id) on delete cascade
);
create index if not exists challenge_checkins_owner_day_idx on public.challenge_checkins(user_id, checked_on desc);
alter table public.challenge_checkins enable row level security;
drop policy if exists owner_all on public.challenge_checkins;
create policy owner_all on public.challenge_checkins for all to authenticated using (user_id = auth.uid()) with check (
  user_id = auth.uid() and exists (
    select 1 from public.personal_challenges c where c.id = challenge_id and c.user_id = auth.uid()
  )
);
