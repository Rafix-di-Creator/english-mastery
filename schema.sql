create table public.em_progress (user_id uuid not null references auth.users(id) on delete cascade, card_id text not null, status text not null check(status in ('again','hard','good','easy','mastered')), repetitions integer not null default 0 check(repetitions>=0), due_at timestamptz, updated_at timestamptz not null default now(), primary key(user_id,card_id));
alter table public.em_progress enable row level security;
revoke all on public.em_progress from anon, authenticated;
grant select,insert,update,delete on public.em_progress to authenticated;
create policy own_progress on public.em_progress for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
