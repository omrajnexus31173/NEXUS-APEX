-- Stage 2: user-owned automation definitions/run history and wealth goal ledgers.
create table if not exists public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  trigger_type text not null check (trigger_type in ('deadline','habit','budget','task_status','goal_milestone')),
  trigger_config jsonb not null default '{}'::jsonb,
  condition_config jsonb not null default '{}'::jsonb,
  action_config jsonb not null default '{"type":"in_app_notification"}'::jsonb check (coalesce(action_config->>'type','') = 'in_app_notification'),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_rules_owner_enabled_idx on public.automation_rules(user_id, enabled, trigger_type);
alter table public.automation_rules enable row level security;
drop policy if exists owner_all on public.automation_rules;
create policy owner_all on public.automation_rules for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.automation_rules(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  occurrence_key text not null,
  status text not null check (status in ('sent','failed')),
  message text not null default '',
  error_message text,
  created_at timestamptz not null default now(),
  unique(rule_id, occurrence_key)
);
create index if not exists automation_runs_owner_created_idx on public.automation_runs(user_id, created_at desc);
alter table public.automation_runs enable row level security;
drop policy if exists owner_all on public.automation_runs;
create policy owner_all on public.automation_runs for all to authenticated using (user_id = auth.uid()) with check (
  user_id = auth.uid() and exists (select 1 from public.automation_rules r where r.id = rule_id and r.user_id = auth.uid())
);

create table if not exists public.wealth_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_type text not null check (goal_type in ('savings','emergency_fund','debt','milestone')),
  title text not null check (char_length(title) between 1 and 100),
  description text not null default '' check (char_length(description) <= 500),
  target_amount numeric(14,2) not null check (target_amount > 0),
  current_amount numeric(14,2) not null default 0 check (current_amount >= 0),
  target_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (goal_type <> 'debt' or current_amount <= target_amount)
);
create index if not exists wealth_goals_owner_created_idx on public.wealth_goals(user_id, created_at desc);
alter table public.wealth_goals enable row level security;
drop policy if exists owner_all on public.wealth_goals;
create policy owner_all on public.wealth_goals for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create table if not exists public.wealth_goal_entries (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.wealth_goals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_type text not null check (entry_type in ('contribution','withdrawal','payment','milestone')),
  amount numeric(14,2) not null default 0 check (amount >= 0),
  source_transaction_id uuid,
  note text not null default '' check (char_length(note) <= 300),
  happened_on date not null default current_date,
  created_at timestamptz not null default now(),
  check ((entry_type = 'milestone' and amount = 0) or (entry_type <> 'milestone' and amount > 0)),
  foreign key (goal_id, user_id) references public.wealth_goals(id, user_id) on delete cascade
);
create unique index if not exists wealth_goal_entry_transaction_once_idx on public.wealth_goal_entries(goal_id, source_transaction_id) where source_transaction_id is not null;
create index if not exists wealth_goal_entries_owner_date_idx on public.wealth_goal_entries(user_id, happened_on desc);
alter table public.wealth_goal_entries enable row level security;
drop policy if exists owner_all on public.wealth_goal_entries;
create policy owner_all on public.wealth_goal_entries for all to authenticated using (user_id = auth.uid()) with check (
  user_id = auth.uid() and exists (select 1 from public.wealth_goals g where g.id = goal_id and g.user_id = auth.uid())
);

create or replace function public.validate_wealth_entry() returns trigger
language plpgsql set search_path = '' as $$
declare v_goal public.wealth_goals%rowtype; v_tx_amount numeric(14,2);
begin
  select * into v_goal from public.wealth_goals where id = new.goal_id and user_id = new.user_id;
  if not found then raise exception 'Wealth goal is unavailable'; end if;
  if (v_goal.goal_type = 'debt' and new.entry_type not in ('payment','milestone')) or
     (v_goal.goal_type <> 'debt' and new.entry_type not in ('contribution','withdrawal','milestone')) then
    raise exception 'Entry type is not valid for this goal';
  end if;
  if new.source_transaction_id is not null then
    select t.amount into v_tx_amount from public.transactions t where t.id = new.source_transaction_id and t.user_id = new.user_id;
    if not found then raise exception 'Linked transaction is unavailable'; end if;
    if new.entry_type = 'milestone' or new.amount <> v_tx_amount then raise exception 'The entry amount must match the linked transaction'; end if;
  end if;
  return new;
end; $$;
drop trigger if exists wealth_entry_validate on public.wealth_goal_entries;
create trigger wealth_entry_validate before insert or update on public.wealth_goal_entries for each row execute function public.validate_wealth_entry();

create or replace function public.apply_wealth_entry_delta() returns trigger
language plpgsql set search_path = '' as $$
declare v_goal public.wealth_goals%rowtype; v_delta numeric(14,2);
begin
  if tg_op in ('UPDATE','DELETE') then
    select * into v_goal from public.wealth_goals where id = old.goal_id and user_id = old.user_id for update;
    if found and old.entry_type <> 'milestone' then
      v_delta := case when (v_goal.goal_type = 'debt' and old.entry_type = 'payment') or (v_goal.goal_type <> 'debt' and old.entry_type = 'withdrawal') then old.amount else -old.amount end;
      update public.wealth_goals set current_amount = current_amount + v_delta, updated_at = now() where id = old.goal_id and user_id = old.user_id;
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    select * into v_goal from public.wealth_goals where id = new.goal_id and user_id = new.user_id for update;
    if new.entry_type <> 'milestone' then
      v_delta := case when (v_goal.goal_type = 'debt' and new.entry_type = 'payment') or (v_goal.goal_type <> 'debt' and new.entry_type = 'withdrawal') then -new.amount else new.amount end;
      update public.wealth_goals set current_amount = current_amount + v_delta, updated_at = now() where id = new.goal_id and user_id = new.user_id;
    end if;
  end if;
  return coalesce(new, old);
end; $$;
drop trigger if exists wealth_entry_apply_delta on public.wealth_goal_entries;
create trigger wealth_entry_apply_delta after insert or update or delete on public.wealth_goal_entries for each row execute function public.apply_wealth_entry_delta();

-- One owner-scoped, idempotent executor used by the Automation Centre's "Check now" action.
create or replace function public.record_automation_match(p_rule_id uuid, p_occurrence_key text, p_title text, p_body text)
returns text language plpgsql set search_path = '' as $$
declare v_run uuid; v_user uuid := auth.uid(); v_message text := left(coalesce(p_body,''), 500);
begin
  if v_user is null then raise exception 'Sign in to run automations'; end if;
  if not exists (select 1 from public.automation_rules where id=p_rule_id and user_id=v_user and enabled) then raise exception 'Automation is unavailable'; end if;
  insert into public.automation_runs(rule_id,user_id,occurrence_key,status,message)
  values(p_rule_id,v_user,p_occurrence_key,'sent',v_message)
  on conflict(rule_id,occurrence_key) do nothing returning id into v_run;
  if v_run is null then return 'already_recorded'; end if;
  begin
    insert into public.notifications(user_id,title,body) values(v_user,left(p_title,120),v_message);
  exception when others then
    update public.automation_runs set status='failed', error_message=left(sqlerrm,500) where id=v_run and user_id=v_user;
    return 'failed';
  end;
  return 'sent';
end; $$;
revoke all on function public.record_automation_match(uuid,text,text,text) from public;
grant execute on function public.record_automation_match(uuid,text,text,text) to authenticated;

create or replace function public.execute_due_automations(p_rule_id uuid default null)
returns table(rules_checked integer, notifications_created integer, failures integer)
language plpgsql set search_path = '' as $$
declare r public.automation_rules%rowtype; item record; v_days integer; v_threshold numeric; v_status text; v_count integer := 0; v_sent integer := 0; v_failed integer := 0; v_key text; v_title text; v_body text; v_status_filter text; v_category text;
begin
  if auth.uid() is null then raise exception 'Sign in to run automations'; end if;
  for r in select * from public.automation_rules where user_id=auth.uid() and enabled and (p_rule_id is null or id=p_rule_id) loop
    v_days := greatest(0,least(30,case when coalesce(r.trigger_config->>'days_before','') ~ '^[0-9]{1,2}$' then (r.trigger_config->>'days_before')::integer else 1 end));
    v_threshold := greatest(1,least(100,case when coalesce(r.trigger_config->>'threshold_percent','') ~ '^[0-9]{1,3}$' then (r.trigger_config->>'threshold_percent')::numeric else 80 end));
    v_status_filter := coalesce(r.trigger_config->>'status','completed');
    v_category := nullif(r.trigger_config->>'category','');
    v_title := left(coalesce(nullif(r.action_config->>'title',''),r.name),120);
    v_body := left(coalesce(nullif(r.action_config->>'message',''),r.name),500);
    if r.trigger_type='deadline' then
      for item in select t.id,t.title,t.due_at from public.tasks t where t.user_id=auth.uid() and t.status <> 'completed' and t.due_at >= now() and t.due_at <= now()+make_interval(days=>v_days) loop
        v_count:=v_count+1; v_key:='deadline:'||item.id::text||':'||item.due_at::text;
        v_status:=public.record_automation_match(r.id,v_key,v_title,replace(v_body,'{{item}}',item.title));
        if v_status='sent' then v_sent:=v_sent+1; elsif v_status='failed' then v_failed:=v_failed+1; end if;
      end loop;
    elsif r.trigger_type='habit' then
      for item in select h.id,h.name from public.habits h where h.user_id=auth.uid() and not exists (select 1 from public.habit_logs l where l.habit_id=h.id and l.user_id=auth.uid() and l.completed and l.logged_on >= case when h.cadence='weekly' then current_date-6 else current_date end) loop
        v_count:=v_count+1; v_key:='habit:'||item.id::text||':'||current_date::text;
        v_status:=public.record_automation_match(r.id,v_key,v_title,replace(v_body,'{{item}}',item.name));
        if v_status='sent' then v_sent:=v_sent+1; elsif v_status='failed' then v_failed:=v_failed+1; end if;
      end loop;
    elsif r.trigger_type='budget' then
      for item in select b.id,b.name,b.category,b.amount,b.month from public.budgets b where b.user_id=auth.uid() and b.month=date_trunc('month',current_date)::date and (v_category is null or b.category=v_category) and b.amount>0 and (select coalesce(sum(t.amount),0) from public.transactions t where t.user_id=auth.uid() and t.kind='expense' and t.category=b.category and t.occurred_on>=b.month and t.occurred_on<(b.month+interval '1 month')::date) >= b.amount*v_threshold/100 loop
        v_count:=v_count+1; v_key:='budget:'||item.id::text||':'||item.month::text;
        v_status:=public.record_automation_match(r.id,v_key,v_title,replace(v_body,'{{item}}',item.name));
        if v_status='sent' then v_sent:=v_sent+1; elsif v_status='failed' then v_failed:=v_failed+1; end if;
      end loop;
    elsif r.trigger_type='task_status' then
      for item in select t.id,t.title,t.status,t.updated_at from public.tasks t where t.user_id=auth.uid() and t.status=v_status_filter and t.updated_at >= current_date loop
        v_count:=v_count+1; v_key:='task:'||item.id::text||':'||item.status||':'||item.updated_at::text;
        v_status:=public.record_automation_match(r.id,v_key,v_title,replace(v_body,'{{item}}',item.title));
        if v_status='sent' then v_sent:=v_sent+1; elsif v_status='failed' then v_failed:=v_failed+1; end if;
      end loop;
    elsif r.trigger_type='goal_milestone' then
      for item in select g.id,g.title,g.progress from public.goals g where g.user_id=auth.uid() and g.progress>=greatest(1,least(100,case when coalesce(r.trigger_config->>'threshold_percent','') ~ '^[0-9]{1,3}$' then (r.trigger_config->>'threshold_percent')::integer else 100 end)) loop
        v_count:=v_count+1; v_key:='goal:'||item.id::text||':'||item.progress::text;
        v_status:=public.record_automation_match(r.id,v_key,v_title,replace(v_body,'{{item}}',item.title));
        if v_status='sent' then v_sent:=v_sent+1; elsif v_status='failed' then v_failed:=v_failed+1; end if;
      end loop;
    end if;
  end loop;
  return query select v_count,v_sent,v_failed;
end; $$;
revoke all on function public.execute_due_automations(uuid) from public;
grant execute on function public.execute_due_automations(uuid) to authenticated;

-- Record changes can trigger status-, habit-, budget- and goal-based rules immediately.
create or replace function public.dispatch_automations_after_change() returns trigger
language plpgsql set search_path = '' as $$
declare v_owner uuid;
begin
  v_owner := new.user_id;
  if auth.uid() is not null and v_owner=auth.uid() then
    begin
      perform * from public.execute_due_automations(null);
    exception when others then
      -- A rule failure must not block the user's normal record write. Centre checks surface errors.
      null;
    end;
  end if;
  return new;
end; $$;
drop trigger if exists tasks_automation_dispatch on public.tasks;
create trigger tasks_automation_dispatch after insert or update on public.tasks for each row execute function public.dispatch_automations_after_change();
drop trigger if exists habit_logs_automation_dispatch on public.habit_logs;
create trigger habit_logs_automation_dispatch after insert or update on public.habit_logs for each row execute function public.dispatch_automations_after_change();
drop trigger if exists transactions_automation_dispatch on public.transactions;
create trigger transactions_automation_dispatch after insert or update on public.transactions for each row execute function public.dispatch_automations_after_change();
drop trigger if exists goals_automation_dispatch on public.goals;
create trigger goals_automation_dispatch after insert or update on public.goals for each row execute function public.dispatch_automations_after_change();
create or replace trigger automation_rules_updated_at before update on public.automation_rules for each row execute function public.set_updated_at();
