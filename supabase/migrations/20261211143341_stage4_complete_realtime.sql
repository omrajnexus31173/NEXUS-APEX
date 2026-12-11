-- Enable owner-visible realtime change events for all remaining first-party modules.
do $$
declare t text;
begin
 foreach t in array array['profiles','chapters','budgets','savings_goals','habits','habit_logs','folders','attachments','dashboard_preferences','user_settings'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
     execute format('alter publication supabase_realtime add table public.%I',t);
   end if;
 end loop;
end $$;
