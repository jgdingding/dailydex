-- Dailydex Baseline & v2 Hardening Migration (100% Idempotent)
-- Safe to run on both fresh Supabase databases AND existing v1 databases.
-- Deployed automatically during Vercel builds via scripts/migrate.mjs when DATABASE_URL is set.

create extension if not exists "pgcrypto";

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[a-z0-9._-]{2,30}$'),
  display_name text not null,
  avatar_emoji text not null default '🧩',
  accent_color text not null default '#10b981',
  tagline text not null default '',
  created_at timestamptz not null default now()
);

-- Normalize any legacy mixed-case usernames before creating case-insensitive unique index
update public.profiles
set username = lower(username)
where username <> lower(username);

create unique index if not exists profiles_username_lower_uidx
  on public.profiles (lower(username));

-- 2. Games Catalog (built-in system games + user-created custom games)
create table if not exists public.games (
  id text primary key,
  name text not null,
  short_name text not null,
  variant text,
  publisher text,
  category text not null default 'custom',
  url text not null default '',
  icon text not null default '🎮',
  accent_color text not null default '#10b981',
  scoring_kind text not null default 'points',
  score_unit text not null default 'pts',
  lower_is_better boolean not null default false,
  has_win_loss boolean not null default false,
  supports_paste boolean not null default true,
  description text not null default '',
  is_system boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 3. User's Daily Rotation (tracked games)
create table if not exists public.user_games (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id) on delete cascade,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, game_id)
);

-- 4. Skipped Games (per-day skips that keep the game in your rotation)
create table if not exists public.skipped_games (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id) on delete cascade,
  skip_date date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, game_id, skip_date)
);

-- 5. Daily Game Entries
create table if not exists public.daily_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id) on delete cascade,
  play_date date not null,
  puzzle_number text,
  outcome text not null default 'none' check (outcome in ('won', 'lost', 'completed', 'none')),
  score_value numeric,
  score_max numeric,
  score_display text not null,
  normalized_score numeric check (normalized_score >= 0 and normalized_score <= 100),
  emoji_grid text,
  raw_text text,
  metadata jsonb not null default '{}'::jsonb,
  source text not null default 'paste' check (source in ('paste', 'manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, game_id, play_date)
);

create index if not exists idx_daily_entries_user_date
  on public.daily_entries (user_id, play_date desc);

create index if not exists idx_daily_entries_game_date
  on public.daily_entries (game_id, play_date desc);

-- 6. Friendships (Mutual Request -> Accept Model)
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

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

-- Canonical symmetric unique constraint so (A, B) and (B, A) cannot both exist
create unique index if not exists friendships_pair_uidx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- Prevent mutating requester_id or addressee_id on update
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

-- Helper: check if two users are accepted friends (hardened search_path)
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

-- Updated-at trigger for daily_entries
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_daily_entries_updated_at on public.daily_entries;
create trigger trg_daily_entries_updated_at
  before update on public.daily_entries
  for each row execute function public.touch_updated_at();

-- Auto-create profile row when a new auth.users account signs up (collision-proof)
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.user_games enable row level security;
alter table public.skipped_games enable row level security;
alter table public.daily_entries enable row level security;
alter table public.friendships enable row level security;

-- RLS Policies
drop policy if exists "Profiles are viewable by authenticated users" on public.profiles;
create policy "Profiles are viewable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can insert their own profile" on public.profiles;
create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "System and own or friends custom games are viewable" on public.games;
create policy "System and own or friends custom games are viewable"
  on public.games for select
  to authenticated
  using (
    is_system = true
    or created_by = auth.uid()
    or (created_by is not null and public.are_friends(auth.uid(), created_by))
  );

drop policy if exists "Users can create custom games" on public.games;
create policy "Users can create custom games"
  on public.games for insert
  to authenticated
  with check (is_system = false and created_by = auth.uid());

drop policy if exists "Users can delete their own custom games" on public.games;
create policy "Users can delete their own custom games"
  on public.games for delete
  to authenticated
  using (is_system = false and created_by = auth.uid());

drop policy if exists "Users manage their own rotation" on public.user_games;
create policy "Users manage their own rotation"
  on public.user_games for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users manage their own skipped games" on public.skipped_games;
create policy "Users manage their own skipped games"
  on public.skipped_games for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can view own and friends daily entries" on public.daily_entries;
create policy "Users can view own and friends daily entries"
  on public.daily_entries for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.are_friends(auth.uid(), user_id)
  );

drop policy if exists "Users can insert their own daily entries" on public.daily_entries;
create policy "Users can insert their own daily entries"
  on public.daily_entries for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update their own daily entries" on public.daily_entries;
create policy "Users can update their own daily entries"
  on public.daily_entries for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can delete their own daily entries" on public.daily_entries;
create policy "Users can delete their own daily entries"
  on public.daily_entries for delete
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Users can view their friendships" on public.friendships;
create policy "Users can view their friendships"
  on public.friendships for select
  to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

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

-- Seed Built-in Games Catalog (44 games)
insert into public.games (id, name, short_name, variant, publisher, category, url, icon, accent_color, scoring_kind, score_unit, lower_is_better, has_win_loss, supports_paste, description, is_system)
values
  ('routle-sf-muni', 'Routle — SF Muni', 'Routle SF', 'SF Muni', 'Routle', 'geography', 'https://www.routle.city/muni', '🚋', '#ef4444', 'attempts', 'guesses', true, true, true, 'Guess the daily San Francisco Muni transit route in 5 tries.', true),
  ('routle-nyc-subway', 'Routle — NYC Subway', 'Routle NYC', 'New York Subway', 'Routle', 'geography', 'https://www.routle.city/mta', '🚇', '#2563eb', 'attempts', 'guesses', true, true, true, 'Guess the daily New York City MTA subway line in 5 tries.', true),
  ('maptap', 'MapTap', 'MapTap', null, 'MapTap', 'geography', 'https://www.maptap.gg', '🗺️', '#0ea5e9', 'points', 'pts', false, false, true, 'Pin 5 world locations on the map for maximum precision points.', true),
  ('perceptle', 'Perceptle', 'Perceptle', null, 'Perceptle', 'perception', 'https://perceptle.com', '🎯', '#8b5cf6', 'points', 'score', false, false, true, '5 daily sensory & intuition challenges graded A–F.', true),
  ('dailyorbs', 'DailyOrbs', 'DailyOrbs', null, 'DailyOrbs', 'logic', 'https://dailyorbs.com', '🔮', '#f59e0b', 'points', 'orbs', false, true, true, 'Daily orb puzzle—reach 6 orbs (🏆) to win, then push for bonus orbs.', true),
  ('more-less', 'More/Less', 'More/Less', null, 'less.gg', 'trivia', 'https://less.gg/moreless', '⚖️', '#10b981', 'fraction', '/25', false, false, true, '25 rapid-fire higher-or-lower comparisons across 5 categories.', true),
  ('krillion', 'Krillion', 'Krillion', null, 'Krillion', 'trivia', 'https://krillion.gg', '🦐', '#f97316', 'points', 'pts', false, false, true, 'Daily ocean-themed estimation & scoring challenge.', true),
  ('minute-cryptic', 'Minute Cryptic', 'Minute Cryptic', null, 'Minute Cryptic', 'word', 'https://www.minutecryptic.com', '🕵️', '#9333ea', 'hints', 'hints', true, true, true, 'One clever cryptic crossword clue a day against community par.', true),
  ('redactle', 'Redactle', 'Redactle', null, 'Redactle', 'word', 'https://redactle.net', '⬛', '#334155', 'guesses', 'guesses', true, true, true, 'Uncover the redacted Wikipedia article in as few guesses as possible.', true),
  ('travle', 'Travle', 'Travle', null, 'Travle', 'geography', 'https://travle.earth', '🌍', '#14b8a6', 'hints', 'extra', true, true, true, 'Connect two countries via bordering neighbors in the fewest steps.', true),
  ('nyt-wordle', 'Wordle', 'Wordle', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/games/wordle', '🟩', '#16a34a', 'attempts', 'guesses', true, true, true, 'Guess the 5-letter word in 6 tries.', true),
  ('nyt-connections', 'Connections', 'Connections', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/games/connections', '🧩', '#eab308', 'attempts', 'mistakes', true, true, true, 'Group 16 words into 4 hidden categories with up to 3 mistakes.', true),
  ('nyt-strands', 'Strands', 'Strands', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/games/strands', '🧵', '#0284c7', 'hints', 'hints', true, false, true, 'Find theme words and the Spangram in the daily letter grid.', true),
  ('nyt-spelling-bee', 'Spelling Bee', 'Spelling Bee', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/puzzles/spelling-bee', '🐝', '#facc15', 'rank', 'rank', false, false, true, 'Paste your Genius share link or tap your rank directly.', true),
  ('nyt-mini', 'The Mini', 'NYT Mini', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/crosswords/game/mini', '🗞️', '#0f172a', 'time', 'sec', true, false, true, 'Bite-sized daily 5×5 crossword—log your solve time in seconds.', true),
  ('nyt-midi', 'The Midi', 'NYT Midi', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/crosswords/game/midi', '📰', '#1e293b', 'time', 'sec', true, false, true, 'Mid-sized daily crossword bridging the Mini and the full Crossword.', true),
  ('nyt-crossword', 'The Crossword', 'NYT Crossword', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/crosswords/game/daily', '✍️', '#334155', 'time', 'sec', true, false, true, 'The flagship daily New York Times crossword puzzle.', true),
  ('nyt-pips', 'Pips', 'NYT Pips', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/games/pips', '🀱', '#db2777', 'time', 'sec', true, false, true, 'Place dominoes onto the board to satisfy every region''s pip rules.', true),
  ('nyt-letter-boxed', 'Letter Boxed', 'Letter Boxed', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/puzzles/letter-boxed', '📦', '#f97316', 'attempts', 'words', true, true, true, 'Connect perimeter letters to use every letter in as few words as possible.', true),
  ('nyt-tiles', 'Tiles', 'NYT Tiles', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/puzzles/tiles', '🔷', '#06b6d4', 'points', 'combo', false, false, true, 'Match layered visual motifs across the board to keep your streak alive.', true),
  ('nyt-sudoku', 'NYT Sudoku', 'NYT Sudoku', null, 'NYT Games', 'nyt', 'https://www.nytimes.com/puzzles/sudoku', '🔢', '#475569', 'time', 'sec', true, false, true, 'Daily Easy, Medium, and Hard 9×9 number-placement grids.', true),
  ('linkedin-queens', 'LinkedIn Queens', 'LI Queens', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/queens/', '👑', '#0a66c2', 'time', 'sec', true, false, true, 'Place one crown per row, column, and colored region.', true),
  ('linkedin-tango', 'LinkedIn Tango', 'LI Tango', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/tango/', '☀️', '#2563eb', 'time', 'sec', true, false, true, 'Balance suns and moons with zero triples and constraint clues.', true),
  ('linkedin-zip', 'LinkedIn Zip', 'LI Zip', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/zip/', '⚡', '#1d4ed8', 'time', 'sec', true, false, true, 'Draw one continuous numbered path covering every cell.', true),
  ('linkedin-pinpoint', 'LinkedIn Pinpoint', 'LI Pinpoint', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/pinpoint/', '📌', '#0284c7', 'attempts', 'guesses', true, true, true, 'Guess the hidden category connecting 5 revealed clues in as few tries as possible.', true),
  ('linkedin-crossclimb', 'LinkedIn Crossclimb', 'LI Crossclimb', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/crossclimb/', '🪜', '#0369a1', 'time', 'sec', true, false, true, 'Solve trivia clues and arrange a 1-letter-change word ladder to unlock top & bottom.', true),
  ('linkedin-mini-sudoku', 'LinkedIn Mini Sudoku', 'LI Mini Sudoku', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/mini-sudoku/', '🧮', '#1e40af', 'time', 'sec', true, false, true, 'Fast daily 6×6 Sudoku grid.', true),
  ('linkedin-patches', 'LinkedIn Patches', 'LI Patches', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/patches/', '🟪', '#7c3aed', 'time', 'sec', true, false, true, 'Partition the grid into rectangles matching each area and shape clue.', true),
  ('linkedin-wend', 'LinkedIn Wend', 'LI Wend', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/wend/', '🔤', '#2563eb', 'time', 'sec', true, false, true, 'Connect adjacent letters to form words using every tile once.', true),
  ('linkedin-sumbreak', 'LinkedIn Sumbreak', 'LI Sumbreak', null, 'LinkedIn Games', 'linkedin', 'https://www.linkedin.com/games/sumbreak/', '➕', '#0ea5e9', 'time', 'sec', true, false, true, 'Group and eliminate numbers in the grid to hit every target sum.', true),
  ('wonderhop', 'Wonderhop', 'Wonderhop', null, 'Listdle Favorite', 'trivia', 'https://wonderhop.io/en/', '🐇', '#10b981', 'points', 'pts', false, false, true, 'Climb with the answer everyone gives, or dive with the one nobody gives.', true),
  ('hundo', 'Hundo', 'Hundo', null, 'Listdle Favorite', 'trivia', 'https://playhundo.com', '💯', '#f43f5e', 'points', 'pts', false, true, true, 'Daily trivia & card-betting challenge where you aim to hit 100.', true),
  ('seldom', 'Seldom', 'Seldom', null, 'Listdle Favorite', 'trivia', 'https://seldom.io', '🦄', '#a855f7', 'points', 'pts', false, false, true, 'Daily trivia where rare answers beat obvious ones.', true),
  ('majority', 'Majority', 'Majority', null, 'Listdle Favorite', 'trivia', 'https://playmajority.com', '🗣️', '#06b6d4', 'points', 'pts', false, false, true, 'Read the room and guess what most people answer to daily prompts.', true),
  ('top-answer-club', 'Top Answer Club', 'Top Answer', null, 'Listdle Favorite', 'trivia', 'https://topanswerclub.com', '📋', '#f59e0b', 'points', 'pts', false, false, true, 'Family Feud-style daily survey quiz—guess the most popular answers.', true),
  ('framed', 'Framed', 'Framed', null, 'Listdle Favorite', 'trivia', 'https://framed.wtf', '🎬', '#ef4444', 'attempts', 'guesses', true, true, true, 'Guess the featured movie from up to 6 sequential still frames.', true),
  ('bandle', 'Bandle', 'Bandle', null, 'Listdle Favorite', 'trivia', 'https://bandle.app', '🎵', '#8b5cf6', 'attempts', 'guesses', true, true, true, 'Name the daily song as instruments layer in one track at a time.', true),
  ('guessthegame', 'GuessTheGame', 'GuessTheGame', null, 'Listdle Favorite', 'trivia', 'https://guessthe.game', '🕹️', '#6366f1', 'attempts', 'guesses', true, true, true, 'Identify the daily video game from up to 6 progressive screenshots.', true),
  ('contexto', 'Contexto', 'Contexto', null, 'Listdle Favorite', 'word', 'https://contexto.me', '🧭', '#14b8a6', 'guesses', 'guesses', true, true, true, 'Hunt down the secret word ranked by AI semantic similarity.', true),
  ('waffle', 'Waffle', 'Waffle', null, 'Listdle Favorite', 'word', 'https://wafflegame.net', '🧇', '#eab308', 'points', 'stars', false, true, true, 'Swap letters in a waffle-shaped grid to solve 6 interlocking words.', true),
  ('globle', 'Globle', 'Globle', null, 'Listdle Favorite', 'geography', 'https://globle-game.com', '🌐', '#f97316', 'guesses', 'guesses', true, true, true, 'Find the mystery country using temperature-colored distance clues.', true),
  ('worldle', 'Worldle', 'Worldle', null, 'Listdle Favorite', 'geography', 'https://worldle.teuteuf.fr', '🗺️', '#0284c7', 'attempts', 'guesses', true, true, true, 'Guess the daily country or territory from its silhouette.', true),
  ('timeguessr', 'TimeGuessr', 'TimeGuessr', null, 'Listdle Favorite', 'geography', 'https://timeguessr.com', '📸', '#d97706', 'points', 'pts', false, false, true, 'Pinpoint both the exact year and location of 5 historic photos.', true),
  ('costcodle', 'Costcodle', 'Costcodle', null, 'Listdle Favorite', 'perception', 'https://costcodle.com', '🛒', '#dc2626', 'attempts', 'guesses', true, true, true, 'Guess the exact retail price of a featured Costco item in 6 tries.', true)
on conflict (id) do nothing;
