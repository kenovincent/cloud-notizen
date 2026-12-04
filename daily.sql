begin;
create table public.trainer_memory (
  owner_id uuid not null references auth.users on delete cascade,
  skill text not null,
  card jsonb not null,
  revision integer not null,
  primary key(owner_id, skill)
);
create table public.trainer_attempts (
  owner_id uuid not null references auth.users on delete cascade,
  token uuid not null,
  exercise text not null,
  correct boolean not null,
  daily boolean not null,
  practiced_at timestamptz not null default now(),
  day date not null default ((now() at time zone 'Europe/Berlin')::date),
  primary key(owner_id,token)
);
create index trainer_attempt_day on public.trainer_attempts(owner_id,day) where daily;
alter table public.trainer_memory enable row level security;
alter table public.trainer_attempts enable row level security;
revoke all on public.trainer_memory, public.trainer_attempts from public, anon, authenticated;
grant select on public.trainer_memory, public.trainer_attempts to authenticated;
create policy own_memory on public.trainer_memory for select to authenticated using (owner_id=(select auth.uid()));
create policy own_attempts on public.trainer_attempts for select to authenticated using (owner_id=(select auth.uid()));
create function public.save_trainer_attempt(p_token uuid,p_exercise text,p_skill text,p_correct boolean,p_daily boolean,p_card jsonb,p_revision integer)
returns text language plpgsql security definer set search_path='' as $$
declare learner uuid:=auth.uid();
begin
 if learner is null or p_skill !~ '^[a-z-]+:(de|lb)$' or p_exercise !~ '^[a-z-]+:(de|lb)$' then raise exception 'Invalid attempt'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(learner::text,0));
 if exists(select from public.trainer_attempts where owner_id=learner and token=p_token) then return 'saved'; end if;
 if p_daily and (select count(*) from public.trainer_attempts where owner_id=learner and daily and day=(now() at time zone 'Europe/Berlin')::date)>=8 then return 'limit'; end if;
 if coalesce((select revision from public.trainer_memory where owner_id=learner and skill=p_skill),0)<>p_revision then return 'stale'; end if;
 insert into public.trainer_memory values(learner,p_skill,p_card,p_revision+1)
 on conflict(owner_id,skill) do update set card=excluded.card,revision=excluded.revision;
 insert into public.trainer_attempts(owner_id,token,exercise,correct,daily) values(learner,p_token,p_exercise,p_correct,p_daily);
 insert into public.language_progress values(learner,p_exercise,case when p_correct then 'solved' else 'revealed' end) on conflict do nothing;
 return 'saved';
end $$;
revoke all on function public.save_trainer_attempt(uuid,text,text,boolean,boolean,jsonb,integer) from public,anon;
grant execute on function public.save_trainer_attempt(uuid,text,text,boolean,boolean,jsonb,integer) to authenticated;
commit;
