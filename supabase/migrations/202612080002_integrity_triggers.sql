-- Keep updated_at accurate on editable user records and prevent cross-account project links.
do $$
declare t text;
begin
  foreach t in array array['profiles','subjects','chapters','transactions','budgets','savings_goals','projects','tasks','calendar_events','habits','goals','notes','dashboard_preferences','user_settings'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;
alter table public.projects add constraint projects_id_user_unique unique(id,user_id);
alter table public.tasks drop constraint if exists tasks_project_id_fkey;
alter table public.tasks add constraint tasks_project_owner_fk foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade;
alter table public.subjects add constraint subjects_id_user_unique unique(id,user_id);
alter table public.chapters drop constraint if exists chapters_subject_id_fkey;
alter table public.chapters add constraint chapters_subject_owner_fk foreign key(subject_id,user_id) references public.subjects(id,user_id) on delete cascade;
alter table public.lectures drop constraint if exists lectures_subject_id_fkey;
alter table public.lectures add constraint lectures_subject_owner_fk foreign key(subject_id,user_id) references public.subjects(id,user_id) on delete cascade;
alter table public.attendance_records drop constraint if exists attendance_records_subject_id_fkey;
alter table public.attendance_records add constraint attendance_subject_owner_fk foreign key(subject_id,user_id) references public.subjects(id,user_id) on delete cascade;
alter table public.habits add constraint habits_id_user_unique unique(id,user_id);
alter table public.habit_logs drop constraint if exists habit_logs_habit_id_fkey;
alter table public.habit_logs add constraint habit_logs_habit_owner_fk foreign key(habit_id,user_id) references public.habits(id,user_id) on delete cascade;
