-- Keep the user's record write independent from automation errors, while making errors visible in the rule history.
create or replace function public.dispatch_automations_after_change() returns trigger
language plpgsql set search_path = '' as $$
declare v_owner uuid; v_error text; v_rule record;
begin
  v_owner := new.user_id;
  if auth.uid() is not null and v_owner=auth.uid() then
    begin
      perform * from public.execute_due_automations(null);
    exception when others then
      get stacked diagnostics v_error = message_text;
      for v_rule in select id from public.automation_rules where user_id=v_owner and enabled loop
        begin
          insert into public.automation_runs(rule_id,user_id,occurrence_key,status,message,error_message)
          values(v_rule.id,v_owner,'dispatch-error:'||txid_current()::text||':'||clock_timestamp()::text,'failed','Record-change automation check failed',left(v_error,500))
          on conflict(rule_id,occurrence_key) do nothing;
        exception when others then
          null;
        end;
      end loop;
    end;
  end if;
  return new;
end; $$;
