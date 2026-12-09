-- 003: single vs multiplayer pricing, player count, special game rates, session extension support

alter table stations
  add column if not exists multiplayer_rate numeric not null default 0;

alter table games_catalog
  add column if not exists special_rate numeric;

alter table sessions
  add column if not exists multiplayer_rate_snapshot numeric not null default 0,
  add column if not exists player_count integer not null default 1,
  add column if not exists game_rate_snapshot numeric;

-- backfill multiplayer_rate from hourly_rate where zero
update stations set multiplayer_rate = hourly_rate where multiplayer_rate = 0 or multiplayer_rate is null;