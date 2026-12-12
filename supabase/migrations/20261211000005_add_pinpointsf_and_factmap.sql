-- Add Pinpoint SF and FactMap to the global built-in games catalog

insert into public.games (
  id, name, short_name, variant, publisher, category, url, icon,
  accent_color, scoring_kind, score_unit, lower_is_better, has_win_loss,
  supports_paste, description, is_system
)
values
  (
    'pinpoint-sf',
    'Pinpoint SF',
    'Pinpoint SF',
    null,
    'Pinpoint SF',
    'geography',
    'https://www.pinpointsf.com',
    '📍',
    '#f97316',
    'points',
    'pts',
    false,
    false,
    true,
    'Daily 5-round San Francisco map challenge: pinpoint neighborhoods, landmarks, parks, restaurants & cross streets (up to 1,000 pts).',
    true
  ),
  (
    'factmap',
    'FactMap',
    'FactMap',
    null,
    'FactMap',
    'geography',
    'https://www.factmap.world',
    '🌎',
    '#0284c7',
    'points',
    'pts',
    false,
    false,
    true,
    'Pinpoint where 5 daily history, science & culture facts happened on the world map (up to 5,000 pts).',
    true
  )
on conflict (id) do nothing;
