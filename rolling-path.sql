begin;
alter table public.trainer_paths add column if not exists rounds jsonb;

-- Keep started rounds stable and pack adjacent, untouched rounds of the same kind.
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
 tail_retry boolean;
begin
 if learner is null or p_day is distinct from (now() at time zone 'Europe/Berlin')::date then raise exception 'Day changed'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(learner::text,0));
 insert into public.trainer_paths(owner_id,day,anchor,initial_tasks)
 values(learner,p_day,p_anchor,'{}') on conflict do nothing;
 select * into strict plan from public.trainer_paths where owner_id=learner and day=p_day for update;
 blocks := plan.rounds;
 if blocks is null then
   blocks := '[]';
   for k in 0..1 loop
     if k=0 then tasks := plan.initial_tasks;
     else
       select array_agg(id order by pos) into tasks from unnest(plan.initial_tasks) with ordinality t(id,pos)
       where plan.answers->(pos::int-1)='false'::jsonb;
     end if;
     for i in 1..coalesce(cardinality(tasks),0) by 8 loop
       blocks := blocks || jsonb_build_array(jsonb_build_object('ids',tasks[i:i+7],'retry',k=1));
     end loop;
   end loop;
 end if;
 with open_slots as (
   select task.id,row_number() over(order by b.pos,task.pos) as pos
   from jsonb_array_elements(blocks) with ordinality b(block,pos)
   cross join lateral jsonb_array_elements_text(b.block->'ids') with ordinality task(id,pos)
 ), seen as (
   select distinct p.exercise_id as id from public.language_progress p
   where p.owner_id=learner and p.exercise_id=any(p_active)
 ), candidates as (
   select s.id,coalesce((m.card->>'due')::timestamptz,r.due_at,'-infinity'::timestamptz) as due
   from seen s left join public.trainer_memory m on m.owner_id=learner and m.skill=s.id
   left join public.language_review_cards r on r.owner_id=learner and r.exercise_id=s.id
 )
 select array_agg(c.id order by c.due,c.id) into tasks from candidates c
 where c.due<=now() and not exists(select from open_slots slot where slot.id=c.id and slot.pos>jsonb_array_length(plan.answers));
 for i in 1..coalesce(cardinality(tasks),0) by 8 loop
   blocks := blocks || jsonb_build_array(jsonb_build_object('ids',tasks[i:i+7],'retry',false));
 end loop;
 for block in select value from jsonb_array_elements(blocks) loop
   if block_offset < jsonb_array_length(plan.answers) then
     packed := packed || jsonb_build_array(block);
     tail_size := 8;
   else
     for id_value in select value from jsonb_array_elements(block->'ids') loop
       if tail_size = 8 or tail_retry is distinct from (block->>'retry')::boolean then
         packed := packed || jsonb_build_array(jsonb_build_object('ids','[]'::jsonb,'retry',block->'retry'));
         tail_size := 0;
         tail_retry := (block->>'retry')::boolean;
       end if;
       packed := jsonb_set(packed,'{-1,ids}',(packed->-1->'ids') || jsonb_build_array(id_value));
       tail_size := tail_size + 1;
     end loop;
   end if;
   block_offset := block_offset + jsonb_array_length(block->'ids');
 end loop;
 blocks := packed;
 if plan.rounds is distinct from blocks then
   update public.trainer_paths set rounds=blocks where owner_id=learner and day=p_day returning * into plan;
 end if;
 return plan;
end $$;

create or replace function public.answer_trainer_path(p_day date,p_position integer,p_token uuid,p_exercise text,p_skill text,p_correct boolean,p_card jsonb,p_revision integer)
returns text language plpgsql security definer set search_path='' as $$
declare learner uuid:=auth.uid(); plan public.trainer_paths; result text; block jsonb; last_block jsonb; pos integer:=0; expected text;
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
   if not p_correct and not (block->>'retry')::boolean then
     last_block:=plan.rounds->-1;
     if (last_block->>'retry')::boolean and jsonb_array_length(last_block->'ids')<8 then
       plan.rounds:=jsonb_set(plan.rounds,'{-1,ids}',(last_block->'ids')||jsonb_build_array(p_exercise));
     else
       plan.rounds:=plan.rounds||jsonb_build_array(jsonb_build_object('ids',jsonb_build_array(p_exercise),'retry',true));
     end if;
   end if;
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
