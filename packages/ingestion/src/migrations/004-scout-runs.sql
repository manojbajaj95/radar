CREATE TABLE scout_runs (
  source TEXT NOT NULL,
  run_key TEXT NOT NULL,
  attempt_id TEXT,
  expires_at INTEGER,
  completed_at TEXT,
  PRIMARY KEY (source, run_key),
  CHECK (
    (completed_at IS NULL AND attempt_id IS NOT NULL AND expires_at IS NOT NULL) OR
    (completed_at IS NOT NULL AND attempt_id IS NULL AND expires_at IS NULL)
  )
);
