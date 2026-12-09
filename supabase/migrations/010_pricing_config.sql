-- ============================================================================
-- 010: Pricing configuration for hourly rates
-- ============================================================================
-- Admin-tweakable hourly rates stored in cafe_settings table
-- ============================================================================

ALTER TABLE cafe_settings
  ADD COLUMN IF NOT EXISTS single_player_hourly_rate INT NOT NULL DEFAULT 99,
  ADD COLUMN IF NOT EXISTS multiplayer_hourly_rate INT NOT NULL DEFAULT 90,
  ADD COLUMN IF NOT EXISTS extra_controller_hourly_rate INT NOT NULL DEFAULT 90,
  ADD COLUMN IF NOT EXISTS special_game_hourly_rate INT NOT NULL DEFAULT 149,
  ADD COLUMN IF NOT EXISTS simulator_hourly_rate INT NOT NULL DEFAULT 149;