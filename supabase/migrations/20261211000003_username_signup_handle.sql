-- Prefer the chosen username directly on signup (e.g. @justin) and only append
-- a UUID suffix if that handle is already taken in public.profiles.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_username text;
  base_handle text;
  suffix text;
  display_val text;
  emoji_val text;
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
  base_handle := substr(base_handle, 1, 20);
  suffix := substr(replace(new.id::text, '-', ''), 1, 8);
  display_val := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), initcap(base_handle));
  emoji_val := coalesce(nullif(trim(new.raw_user_meta_data->>'avatar_emoji'), ''), '🧩');

  -- If user explicitly chose a username, try claiming it cleanly first
  if requested_username is not null then
    begin
      insert into public.profiles (id, username, display_name, avatar_emoji)
      values (new.id, base_handle, display_val, emoji_val)
      on conflict (id) do nothing;
      return new;
    exception when unique_violation then
      -- Fall through to suffixed handle
    end;
  end if;

  begin
    insert into public.profiles (id, username, display_name, avatar_emoji)
    values (new.id, base_handle || '_' || suffix, display_val, emoji_val)
    on conflict (id) do nothing;
  exception when unique_violation then
    insert into public.profiles (id, username, display_name, avatar_emoji)
    values (new.id, 'p_' || substr(replace(new.id::text, '-', ''), 1, 16), display_val, emoji_val)
    on conflict (id) do nothing;
  end;

  return new;
end;
$$;
