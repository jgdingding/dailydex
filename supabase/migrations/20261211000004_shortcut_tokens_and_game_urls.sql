-- 1. Fix built-in game URLs in public.games
update public.games set url = 'https://krillion.io' where id = 'krillion';
update public.games set url = 'https://mayhex.gg/hundo/' where id = 'hundo';
update public.games set url = 'https://www.playseldom.com/' where id = 'seldom';
update public.games set url = 'https://www.majoritygame.com/' where id = 'majority';

-- 2. Personal Shortcut Tokens for Silent Background iOS Shortcut Imports
create table if not exists public.user_shortcut_tokens (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.user_shortcut_tokens enable row level security;

grant select, insert, update, delete on public.user_shortcut_tokens to authenticated;
grant all privileges on public.user_shortcut_tokens to service_role;

drop policy if exists "Users manage their own shortcut token" on public.user_shortcut_tokens;
create policy "Users manage their own shortcut token"
  on public.user_shortcut_tokens for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 3. Authenticated RPCs to fetch or rotate the signed-in user's personal token
create or replace function public.get_or_create_shortcut_token()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_token text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select token into v_token
  from public.user_shortcut_tokens
  where user_id = v_uid;

  if v_token is not null then
    return v_token;
  end if;

  v_token := 'ddx_' || encode(gen_random_bytes(24), 'hex');

  insert into public.user_shortcut_tokens (user_id, token)
  values (v_uid, v_token)
  on conflict (user_id) do nothing;

  select token into v_token
  from public.user_shortcut_tokens
  where user_id = v_uid;

  return v_token;
end;
$$;

create or replace function public.rotate_shortcut_token()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_token text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_token := 'ddx_' || encode(gen_random_bytes(24), 'hex');

  insert into public.user_shortcut_tokens (user_id, token, created_at, last_used_at)
  values (v_uid, v_token, now(), null)
  on conflict (user_id) do update
    set token = excluded.token,
        created_at = now(),
        last_used_at = null;

  return v_token;
end;
$$;

grant execute on function public.get_or_create_shortcut_token() to authenticated;
grant execute on function public.rotate_shortcut_token() to authenticated;

-- 4. Token-authenticated RPCs used by /api/shortcut-log (server-side silent imports)
create or replace function public.shortcut_get_user_custom_games(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_games jsonb;
begin
  if p_token is null or length(p_token) < 20 then
    return jsonb_build_object('ok', false, 'error', 'Invalid shortcut token.');
  end if;

  select user_id into v_uid
  from public.user_shortcut_tokens
  where token = p_token;

  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Invalid or revoked shortcut token.');
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', g.id,
        'name', g.name,
        'shortName', g.short_name,
        'variant', g.variant,
        'publisher', g.publisher,
        'category', g.category,
        'url', g.url,
        'icon', g.icon,
        'accentColor', g.accent_color,
        'scoringKind', g.scoring_kind,
        'scoreUnit', g.score_unit,
        'lowerIsBetter', g.lower_is_better,
        'hasWinLoss', g.has_win_loss,
        'supportsPaste', g.supports_paste,
        'description', g.description,
        'isCustom', true
      )
    ),
    '[]'::jsonb
  )
  into v_games
  from public.games g
  where g.is_system = false and g.created_by = v_uid;

  return jsonb_build_object('ok', true, 'games', v_games);
end;
$$;

create or replace function public.shortcut_log_entry(
  p_token text,
  p_game_id text,
  p_new_game jsonb default null,
  p_entry jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_next_order integer;
  v_play_date date;
  v_outcome text;
begin
  if p_token is null or length(p_token) < 20 then
    return jsonb_build_object('ok', false, 'error', 'Invalid shortcut token.');
  end if;

  select user_id into v_uid
  from public.user_shortcut_tokens
  where token = p_token;

  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Invalid or revoked shortcut token.');
  end if;

  update public.user_shortcut_tokens
  set last_used_at = now()
  where user_id = v_uid;

  -- Optionally create a new custom game owned by this user
  if p_new_game is not null then
    insert into public.games (
      id, name, short_name, variant, publisher, category, url, icon,
      accent_color, scoring_kind, score_unit, lower_is_better, has_win_loss,
      supports_paste, description, is_system, created_by
    )
    values (
      p_game_id,
      coalesce(nullif(trim(p_new_game->>'name'), ''), 'Daily Game'),
      coalesce(nullif(trim(p_new_game->>'shortName'), ''), 'Daily'),
      p_new_game->>'variant',
      p_new_game->>'publisher',
      coalesce(nullif(trim(p_new_game->>'category'), ''), 'custom'),
      coalesce(p_new_game->>'url', ''),
      coalesce(nullif(trim(p_new_game->>'icon'), ''), '🎮'),
      coalesce(nullif(trim(p_new_game->>'accentColor'), ''), '#ec4899'),
      coalesce(nullif(trim(p_new_game->>'scoringKind'), ''), 'points'),
      coalesce(nullif(trim(p_new_game->>'scoreUnit'), ''), 'pts'),
      coalesce((p_new_game->>'lowerIsBetter')::boolean, false),
      coalesce((p_new_game->>'hasWinLoss')::boolean, false),
      coalesce((p_new_game->>'supportsPaste')::boolean, true),
      coalesce(p_new_game->>'description', ''),
      false,
      v_uid
    )
    on conflict (id) do nothing;
  end if;

  -- Ensure the game is tracked in user's daily rotation
  select coalesce(max(sort_order) + 1, 0) into v_next_order
  from public.user_games
  where user_id = v_uid;

  insert into public.user_games (user_id, game_id, is_active, sort_order)
  values (v_uid, p_game_id, true, v_next_order)
  on conflict (user_id, game_id) do update
    set is_active = true;

  -- Optionally upsert daily entry
  if p_entry is not null then
    v_play_date := (p_entry->>'date')::date;
    v_outcome := coalesce(p_entry->>'outcome', 'none');
    if v_outcome not in ('won', 'lost', 'completed', 'none') then
      v_outcome := 'none';
    end if;

    insert into public.daily_entries (
      user_id, game_id, play_date, puzzle_number, outcome,
      score_value, score_max, score_display, normalized_score,
      emoji_grid, raw_text, metadata, source
    )
    values (
      v_uid,
      p_game_id,
      v_play_date,
      p_entry->>'puzzleNumber',
      v_outcome,
      case when p_entry->>'scoreValue' is not null then (p_entry->>'scoreValue')::numeric else null end,
      case when p_entry->>'scoreMax' is not null then (p_entry->>'scoreMax')::numeric else null end,
      coalesce(nullif(trim(p_entry->>'scoreDisplay'), ''), 'Logged'),
      case when p_entry->>'normalizedScore' is not null then greatest(0, least(100, (p_entry->>'normalizedScore')::numeric)) else null end,
      p_entry->>'emojiGrid',
      p_entry->>'rawText',
      coalesce(p_entry->'metadata', '{}'::jsonb),
      'paste'
    )
    on conflict (user_id, game_id, play_date) do update set
      puzzle_number = excluded.puzzle_number,
      outcome = excluded.outcome,
      score_value = excluded.score_value,
      score_max = excluded.score_max,
      score_display = excluded.score_display,
      normalized_score = excluded.normalized_score,
      emoji_grid = excluded.emoji_grid,
      raw_text = excluded.raw_text,
      metadata = excluded.metadata,
      source = excluded.source;

    -- Unskip this game for that day if it was skipped
    delete from public.skipped_games
    where user_id = v_uid and game_id = p_game_id and skip_date = v_play_date;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.shortcut_get_user_custom_games(text) to anon, authenticated;
grant execute on function public.shortcut_log_entry(text, text, jsonb, jsonb) to anon, authenticated;

notify pgrst, 'reload schema';
