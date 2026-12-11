-- True background evaluation through Supabase Cron. No user-provided credentials are needed.
create extension if not exists pg_cron with schema pg_catalog;
create or replace function public.run_scheduled_automations()
returns void language plpgsql security definer set search_path = '' as $$
declare owner_id uuid;
begin
  for owner_id in select distinct user_id from public.automation_rules where enabled loop
    begin
      perform set_config('request.jwt.claim.sub',owner_id::text,true);
      perform set_config('request.jwt.claim.role','authenticated',true);
      perform * from public.execute_due_automations(null);
    exception when others then
      -- Continue other owners; SQL-side failures are recorded by the execution path where possible.
      null;
    end;
  end loop;
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claim.role','',true);
end; $$;
revoke all on function public.run_scheduled_automations() from public, anon, authenticated;
grant execute on function public.run_scheduled_automations() to postgres;
do $$ declare job_id bigint; begin
  select jobid into job_id from cron.job where jobname='nexus-apex-automation-sweep';
  if job_id is not null then perform cron.unschedule(job_id); end if;
  perform cron.schedule('nexus-apex-automation-sweep','*/15 * * * *','select public.run_scheduled_automations();');
end $$;
