-- Dailydex Migration v2 (Idempotent upgrade for existing Supabase projects)
-- Run this once in your Supabase SQL Editor to apply hardened RLS,
-- mutual friend requests, case-insensitive handles, and collision-safe signup.

-- 1. Case-insensitive unique handles
create unique index if not exists profiles_username_lower_uidx
  on public.profiles (lower(username));

-- 2. Symmetric unique pair constraint on friendships + default 'pending'
alter table public.friendships alter column status set default 'pending';

-- Deduplicate any reciprocal (A,B) + (B,A) rows from v1 before adding the symmetric unique index
delete from public.friendships f
using public.friendships f2
where least(f.requester_id, f.addressee_id) = least(f2.requester_id, f2.addressee_id)
  and greatest(f.requester_id, f.addressee_id) = greatest(f2.requester_id, f2.addressee_id)
  and f.id <> f2.id
  and (
    (f2.status = 'accepted' and f.status <> 'accepted')
    or (f2.status = f.status and (f2.created_at < f.created_at or (f2.created_at = f.created_at and f2.id < f.id)))
  );

create unique index if not exists friendships_pair_uidx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- 3. Guard against mutating friendship participants
create or replace function public.guard_friendship_update()
returns trigger
language plpgsql
as $$
begin
  if new.requester_id <> old.requester_id or new.addressee_id <> old.addressee_id then
    raise exception 'Cannot alter friendship participants';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_friendship_update on public.friendships;
create trigger trg_guard_friendship_update
  before update on public.friendships
  for each row execute function public.guard_friendship_update();

-- 4. Harden are_friends() search_path
create or replace function public.are_friends(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester_id = user_a and f.addressee_id = user_b)
        or (f.requester_id = user_b and f.addressee_id = user_a)
      )
  );
$$;

-- 5. Collision-proof handle_new_user() trigger
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_handle text;
  suffix text;
  candidate text;
begin
  base_handle := lower(
    regexp_replace(
      coalesce(new.raw_user_meta_data->>'username', split_part(coalesce(new.email, 'player'), '@', 1)),
      '[^a-z0-9._-]',
      '',
      'g'
    )
  );
  if length(base_handle) < 2 then
    base_handle := 'player';
  end if;
  base_handle := substr(base_handle, 1, 20);
  suffix := substr(replace(new.id::text, '-', ''), 1, 8);
  candidate := base_handle || '_' || suffix;

  begin
    insert into public.profiles (id, username, display_name, avatar_emoji)
    values (
      new.id,
      candidate,
      coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), initcap(base_handle)),
      coalesce(nullif(trim(new.raw_user_meta_data->>'avatar_emoji'), ''), '🧩')
    )
    on conflict (id) do nothing;
  exception when unique_violation then
    insert into public.profiles (id, username, display_name, avatar_emoji)
    values (
      new.id,
      'p_' || substr(replace(new.id::text, '-', ''), 1, 16),
      coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), 'Player'),
      '🧩'
    )
    on conflict (id) do nothing;
  end;

  return new;
end;
$$;

-- 6. Hardened Friendship RLS policies
drop policy if exists "Users can send friend requests" on public.friendships;
create policy "Users can send friend requests"
  on public.friendships for insert
  to authenticated
  with check (requester_id = auth.uid() and status = 'pending');

drop policy if exists "Participants can update friendships" on public.friendships;
drop policy if exists "Addressee can accept or block pending friend requests" on public.friendships;
create policy "Addressee can accept or block pending friend requests"
  on public.friendships for update
  to authenticated
  using (addressee_id = auth.uid() and status = 'pending')
  with check (addressee_id = auth.uid() and status in ('accepted', 'blocked'));

drop policy if exists "Participants can delete friendships" on public.friendships;
create policy "Participants can delete friendships"
  on public.friendships for delete
  to authenticated
  using (
    (requester_id = auth.uid() and status <> 'blocked')
    or addressee_id = auth.uid()
  );

-- 7. Ensure WITH CHECK on profile & entry updates
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users can update their own daily entries" on public.daily_entries;
create policy "Users can update their own daily entries"
  on public.daily_entries for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
