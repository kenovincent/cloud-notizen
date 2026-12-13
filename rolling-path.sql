begin;
alter table public.trainer_paths add column if not exists rounds jsonb;

-- Only FSRS schedules open reviews.
create or replace function public.refresh_trainer_path(p_day date,p_anchor text,p_active text[])
returns public.trainer_paths language plpgsql security definer set search_path='' as $$
declare
 learner uuid := auth.uid();
 plan public.trainer_paths;
 blocks jsonb;
 tasks text[];
 k integer;
 packed jsonb := '[]';
 block jsonb;
 id_value jsonb;
 block_offset integer := 0;
 tail_size integer := 8;
begin
 if learner is null or p_day is distinct from (now() at time zone 'Europe/Berlin')::date then raise exception 'Day changed'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(learner::text,0));
 insert into public.trainer_paths(owner_id,day,anchor,initial_tasks)
 values(learner,p_day,p_anchor,'{}') on conflict do nothing;
 select * into strict plan from public.trainer_paths where owner_id=learner and day=p_day for update;

 -- Preserve answered positions. Rebuild only the unanswered queue from FSRS.
 blocks := plan.rounds;
 if blocks is null then
   blocks := '[]';
   tasks := plan.initial_tasks;
   if jsonb_array_length(plan.answers)>cardinality(tasks) then
     tasks:=tasks||array(select t.id from unnest(plan.initial_tasks) with ordinality t(id,n) where plan.answers->(t.n::int-1)='false'::jsonb);
   end if;
   for i in 1..coalesce(cardinality(tasks),0) by 8 loop
     blocks:=blocks||jsonb_build_array(jsonb_build_object('ids',tasks[i:i+7],'retry',false));
   end loop;
 end if;
 with slots as (
 select x.id,row_number() over(order by b.n,x.n) as seq from jsonb_array_elements(blocks) with ordinality b(part,n) cross join lateral jsonb_array_elements_text(b.part->'ids') with ordinality x(id,n)
 ), pending as (select id,min(seq) as seq from slots where seq>jsonb_array_length(plan.answers) group by id)
 select array_agg(m.skill order by pending.seq nulls last,(m.card->>'due')::timestamptz,m.skill) into tasks
 from public.trainer_memory m left join pending on pending.id=m.skill
 where m.owner_id=learner and m.skill=any(p_active) and (m.card->>'due')::timestamptz<=now();
 for block in select value from jsonb_array_elements(blocks) loop
   exit when block_offset>=jsonb_array_length(plan.answers);
   k:=least(jsonb_array_length(block->'ids'),jsonb_array_length(plan.answers)-block_offset);
   if k=jsonb_array_length(block->'ids') then packed:=packed||jsonb_build_array(block);
   else
     select jsonb_agg(x.val order by x.n) into id_value from jsonb_array_elements(block->'ids') with ordinality x(val,n) where x.n<=k;
     tail_size:=least(8-k,coalesce(cardinality(tasks),0));
     packed:=packed||jsonb_build_array(jsonb_build_object('ids',id_value||coalesce(to_jsonb(tasks[1:tail_size]),'[]'::jsonb),'retry',false));
     tasks:=tasks[tail_size+1:];
   end if;
   block_offset:=block_offset+k;
 end loop;
 if block_offset<>jsonb_array_length(plan.answers) then raise exception 'Invalid answer offset';end if;
 for i in 1..coalesce(cardinality(tasks),0) by 8 loop
   packed:=packed||jsonb_build_array(jsonb_build_object('ids',tasks[i:i+7],'retry',false));
 end loop;
 blocks:=packed;
 if plan.rounds is distinct from blocks then
   update public.trainer_paths set rounds=blocks where owner_id=learner and day=p_day returning * into plan;
 end if;
 return plan;
end $$;

create or replace function public.answer_trainer_path(p_day date,p_position integer,p_token uuid,p_exercise text,p_skill text,p_correct boolean,p_card jsonb,p_revision integer)
returns text language plpgsql security definer set search_path='' as $$
declare learner uuid:=auth.uid(); plan public.trainer_paths; result text; block jsonb; pos integer:=0; expected text;
begin
 if learner is null then raise exception 'Login required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(learner::text,0));
 if exists(select from public.trainer_attempts where owner_id=learner and token=p_token) then return 'saved'; end if;
 select * into plan from public.trainer_paths where owner_id=learner and day=p_day for update;
 if not found or p_day is distinct from (now() at time zone 'Europe/Berlin')::date or jsonb_array_length(plan.answers)<>p_position then return 'stale'; end if;
 if plan.rounds is not null then
   for block in select value from jsonb_array_elements(plan.rounds) loop
     if pos+jsonb_array_length(block->'ids')>p_position then
       expected:=block->'ids'->>(p_position-pos);
       exit;
     end if;
     pos:=pos+jsonb_array_length(block->'ids');
   end loop;
   if expected is null or expected is distinct from p_exercise or p_skill is distinct from p_exercise then return 'stale'; end if;
 end if;
 result:=public.save_trainer_attempt(p_token,p_exercise,p_skill,p_correct,false,p_card,p_revision);
 if result='saved' then
   update public.trainer_attempts set daily=true where owner_id=learner and token=p_token;
   update public.trainer_paths set answers=answers||jsonb_build_array(p_correct),rounds=plan.rounds where owner_id=learner and day=p_day;
 end if;
 return result;
end $$;
revoke all on function public.refresh_trainer_path(date,text,text[]) from public,anon;
grant execute on function public.refresh_trainer_path(date,text,text[]) to authenticated;
commit;
