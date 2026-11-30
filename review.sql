begin;
create table public.language_review_cards (
  owner_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null check (exercise_id ~ '^[a-z][a-z-]{0,47}:(lb|de)$'),
  stage smallint not null check (stage between 0 and 5),
  due_at timestamptz not null,
  primary key (owner_id, exercise_id)
);
create table public.language_review_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  exercise_id text not null,
  round_id uuid not null,
  primary key (owner_id, exercise_id, round_id)
);
alter table public.language_review_cards enable row level security;
alter table public.language_review_receipts enable row level security;
revoke all on public.language_review_cards, public.language_review_receipts from public, anon, authenticated;
grant select on public.language_review_cards to authenticated;
create policy select_own_review_cards on public.language_review_cards
  for select to authenticated using ((select auth.uid()) = owner_id);

create function public.record_language_review(p_exercise_id text, p_round_id uuid, p_correct boolean)
returns table (exercise_id text, stage smallint, due_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  learner uuid := auth.uid();
  previous_stage smallint;
  previous_due timestamptz;
  next_stage smallint;
  review_time timestamptz := now();
  day_intervals integer[] := array[1, 3, 7, 14, 30];
begin
  if learner is null or p_round_id is null or p_correct is null
    or p_exercise_id is null or p_exercise_id !~ '^[a-z][a-z-]{0,47}:(lb|de)$' then
    raise exception 'Invalid review';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(learner::text || '/' || p_exercise_id, 0));
  insert into public.language_review_receipts values (learner, p_exercise_id, p_round_id)
  on conflict on constraint language_review_receipts_pkey do nothing;
  if found then
    select c.stage, c.due_at into previous_stage, previous_due
      from public.language_review_cards c
      where c.owner_id = learner and c.exercise_id = p_exercise_id;
    if not p_correct or previous_due is null or previous_due <= review_time then
      next_stage := case when p_correct then least(coalesce(previous_stage, 0) + 1, 5) else 0 end;
      insert into public.language_review_cards values (
        learner, p_exercise_id, next_stage,
        review_time + pg_catalog.make_interval(days => day_intervals[greatest(next_stage, 1)])
      ) on conflict on constraint language_review_cards_pkey
        do update set stage = excluded.stage, due_at = excluded.due_at;
    end if;
  end if;
  return query select c.exercise_id, c.stage, c.due_at
    from public.language_review_cards c
    where c.owner_id = learner and c.exercise_id = p_exercise_id;
end;
$$;
revoke all on function public.record_language_review(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_language_review(text, uuid, boolean) to authenticated;
commit;
