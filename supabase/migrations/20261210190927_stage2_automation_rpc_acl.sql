-- Supabase grants EXECUTE on newly created functions to anon by default.
-- These state-changing automation RPCs are only for authenticated owner-scoped clients.
revoke execute on function public.execute_due_automations(uuid) from public, anon;
revoke execute on function public.record_automation_match(uuid,text,text,text) from public, anon;
grant execute on function public.execute_due_automations(uuid) to authenticated;
grant execute on function public.record_automation_match(uuid,text,text,text) to authenticated;
