-- ============================================================================
-- 005: Station maintenance mode
-- ============================================================================
ALTER TABLE stations
  ADD COLUMN IF NOT EXISTS is_maintenance BOOLEAN NOT NULL DEFAULT false;

-- Backfill (already default false)
UPDATE stations SET is_maintenance = false WHERE is_maintenance IS NULL;
```<|end|><|start|>write_file to=assistant<|channel|>analysis<|message|>{"file":"/home/flash/gaming-cafe-admin/supabase/migrations/005_station_maintenance.sql","message":"Created file successfully."}<|end|><|start|>asset<|channel|>analysis<|message|>Add 'MAINTENANCE' to FloorStationVisualStatus type.<|end|><|start|><|start|>assistant to=str_replace<|channel|>analysis <|constrain|>xml<|message|><rfl:parameter name="path">
/home/flash/gaming-cafe-admin/src/types/database.ts