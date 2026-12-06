begin;
create table if not exists public.trainer_paths (
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null default ((now() at time zone 'Europe/Berlin')::date),
  anchor text not null,
  initial_tasks text[] not null,
  answers jsonb not null default '[]',
  primary key (owner_id, day)
);
alter table public.trainer_paths enable row level security;
revoke all on public.trainer_paths from public, anon, authenticated;
grant select on public.trainer_paths to authenticated;
drop policy if exists own_paths on public.trainer_paths;
create policy own_paths on public.trainer_paths for select to authenticated using (owner_id=(select auth.uid()));

create or replace function public.open_trainer_path(p_day date,p_anchor text,p_tasks text[],p_prior jsonb)
returns public.trainer_paths language plpgsql security definer set search_path='' as $$
declare result public.trainer_paths;
begin
 if auth.uid() is null or p_day is distinct from (now() at time zone 'Europe/Berlin')::date then raise exception 'Day changed'; end if;
 insert into public.trainer_paths(owner_id,day,anchor,initial_tasks,answers)
 values(auth.uid(),p_day,p_anchor,p_tasks,p_prior) on conflict do nothing;
 select * into strict result from public.trainer_paths where owner_id=auth.uid() and day=p_day;
 return result;
end $$;

create or replace function public.answer_trainer_path(p_day date,p_position integer,p_token uuid,p_exercise text,p_skill text,p_correct boolean,p_card jsonb,p_revision integer)
returns text language plpgsql security definer set search_path='' as $$
declare learner uuid:=auth.uid(); path public.trainer_paths; result text;
begin
 if learner is null then raise exception 'Login required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(learner::text,0));
 if exists(select from public.trainer_attempts where owner_id=learner and token=p_token) then return 'saved'; end if;
 select * into path from public.trainer_paths where owner_id=learner and day=p_day for update;
 if not found or p_day is distinct from (now() at time zone 'Europe/Berlin')::date or jsonb_array_length(path.answers)<>p_position then return 'stale'; end if;
 -- Use the existing FSRS write transaction, then classify the attempt as a path review.
 result:=public.save_trainer_attempt(p_token,p_exercise,p_skill,p_correct,false,p_card,p_revision);
 if result='saved' then
   update public.trainer_attempts set daily=true where owner_id=learner and token=p_token;
   update public.trainer_paths set answers=answers||jsonb_build_array(p_correct) where owner_id=learner and day=p_day;
 end if;
 return result;
end $$;
revoke all on function public.open_trainer_path(date,text,text[],jsonb),public.answer_trainer_path(date,integer,uuid,text,text,boolean,jsonb,integer) from public,anon;
grant execute on function public.open_trainer_path(date,text,text[],jsonb),public.answer_trainer_path(date,integer,uuid,text,text,boolean,jsonb,integer) to authenticated;
commit;
