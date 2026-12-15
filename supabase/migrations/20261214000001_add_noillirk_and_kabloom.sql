-- Add Noillirk and Kabloom to the global built-in games catalog

insert into public.games (
  id, name, short_name, variant, publisher, category, url, icon,
  accent_color, scoring_kind, score_unit, lower_is_better, has_win_loss,
  supports_paste, description, is_system
)
values
  (
    'noillirk',
    'Noillirk',
    'Noillirk',
    null,
    'Noillirk',
    'trivia',
    'https://noillirk.com/',
    '🎈',
    '#38bdf8',
    'points',
    'm',
    false,
    false,
    true,
    'Reverse Krillion — guess the most popular crowd answers across 10 prompts to climb as high as possible (up to 10,000m).',
    true
  ),
  (
    'kabloom',
    'Kabloom',
    'Kabloom',
    null,
    'Kabloom',
    'trivia',
    'https://kabloom.io/play/daily',
    '🌋',
    '#ef4444',
    'fraction',
    '/8',
    false,
    false,
    true,
    'Climb the daily trivia volcano across 8 themed questions without ever repeating an answer.',
    true
  )
on conflict (id) do nothing;
