-- Ensure explicit Postgres table/schema/function privileges for Supabase `authenticated` role
-- and reconcile any columns/constraints from earlier schema iterations.
-- Row-Level Security (RLS) policies continue to strictly enforce ownership & mutual friendships.

-- 1. Schema & Table Grants for `authenticated`
grant usage on schema public to authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.games to authenticated;
grant select, insert, update, delete on public.user_games to authenticated;
grant select, insert, update, delete on public.skipped_games to authenticated;
grant select, insert, update, delete on public.daily_entries to authenticated;
grant select, insert, update, delete on public.friendships to authenticated;

grant execute on function public.are_friends(uuid, uuid) to authenticated;

-- Ensure service_role retains full admin privileges
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

-- 2. Allow users to upsert/update their own custom games
drop policy if exists "Users can update their own custom games" on public.games;
create policy "Users can update their own custom games"
  on public.games for update
  to authenticated
  using (is_system = false and created_by = auth.uid())
  with check (is_system = false and created_by = auth.uid());

-- 3. Defensive column & constraint alignment for databases created from v1
alter table public.profiles add column if not exists tagline text not null default '';
alter table public.profiles add column if not exists accent_color text not null default '#10b981';
alter table public.profiles add column if not exists avatar_emoji text not null default '🧩';

alter table public.games add column if not exists variant text;
alter table public.games add column if not exists publisher text;
alter table public.games add column if not exists has_win_loss boolean not null default false;

alter table public.user_games add column if not exists sort_order integer not null default 0;

alter table public.daily_entries drop constraint if exists daily_entries_outcome_check;
alter table public.daily_entries
  add constraint daily_entries_outcome_check
  check (outcome in ('won', 'lost', 'completed', 'none'));

-- 4. Ask PostgREST to reload its schema cache immediately
notify pgrst, 'reload schema';
