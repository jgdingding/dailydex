-- Default new accounts (including Google OAuth) to their clean email prefix
-- (e.g. "justin" from justin@gmail.com) instead of appending a random hex suffix.
-- Only append a short collision suffix if that exact handle is already taken.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_username text;
  base_handle text;
  display_val text;
  emoji_val text;
  candidate text;
  attempt int;
begin
  requested_username := nullif(trim(coalesce(new.raw_user_meta_data->>'username', '')), '');
  base_handle := lower(
    regexp_replace(
      coalesce(requested_username, split_part(coalesce(new.email, 'player'), '@', 1)),
      '[^a-z0-9._-]',
      '',
      'g'
    )
  );
  if length(base_handle) < 2 then
    base_handle := 'player';
  end if;
  base_handle := substr(base_handle, 1, 24);
  display_val := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    initcap(base_handle)
  );
  emoji_val := coalesce(nullif(trim(new.raw_user_meta_data->>'avatar_emoji'), ''), '🧩');

  -- 1. Always try the clean handle first (works for both Google OAuth and password signups)
  begin
    insert into public.profiles (id, username, display_name, avatar_emoji)
    values (new.id, base_handle, display_val, emoji_val)
    on conflict (id) do nothing;
    return new;
  exception when unique_violation then
    -- Handle already taken; fall through to short numeric suffix
  end;

  -- 2. Try clean readable numeric suffixes (e.g. justin2, justin3, ...)
  for attempt in 2..9 loop
    candidate := substr(base_handle, 1, 28) || attempt::text;
    begin
      insert into public.profiles (id, username, display_name, avatar_emoji)
      values (new.id, candidate, display_val, emoji_val)
      on conflict (id) do nothing;
      return new;
    exception when unique_violation then
      -- Try next digit
    end;
  end loop;

  -- 3. Final collision-proof fallback using short UUID fragment
  begin
    insert into public.profiles (id, username, display_name, avatar_emoji)
    values (
      new.id,
      substr(base_handle, 1, 22) || '_' || substr(replace(new.id::text, '-', ''), 1, 4),
      display_val,
      emoji_val
    )
    on conflict (id) do nothing;
  exception when unique_violation then
    insert into public.profiles (id, username, display_name, avatar_emoji)
    values (
      new.id,
      'p_' || substr(replace(new.id::text, '-', ''), 1, 16),
      display_val,
      emoji_val
    )
    on conflict (id) do nothing;
  end;

  return new;
end;
$$;
