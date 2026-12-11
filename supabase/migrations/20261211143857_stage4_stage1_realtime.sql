-- Include Stage 1's personal challenge history in same-account live sync.
do $$
declare t text;
begin
 foreach t in array array['personal_challenges','challenge_checkins'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
     execute format('alter publication supabase_realtime add table public.%I',t);
   end if;
 end loop;
end $$;
