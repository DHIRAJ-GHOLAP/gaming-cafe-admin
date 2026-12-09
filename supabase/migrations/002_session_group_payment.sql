ALTER TABLE sessions ADD COLUMN IF NOT EXISTS group_id TEXT;
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS payment_mode TEXT
  CHECK (payment_mode IS NULL OR payment_mode IN ('cash','upi','card','due'));

CREATE INDEX IF NOT EXISTS sessions_group_idx ON sessions (group_id);
