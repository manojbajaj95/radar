CREATE TABLE scout_jobs (
  id TEXT PRIMARY KEY NOT NULL,
  job_key TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('collect_source', 'enrich_profile')),
  input_json TEXT NOT NULL CHECK (json_valid(input_json)),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at INTEGER NOT NULL,
  claim_id TEXT,
  lease_until INTEGER,
  checkpoint_json TEXT CHECK (json_valid(checkpoint_json)),
  result_json TEXT CHECK (json_valid(result_json)),
  error TEXT,
  created_at INTEGER NOT NULL,
  CHECK ((status = 'running' AND claim_id IS NOT NULL AND lease_until IS NOT NULL)
    OR (status <> 'running' AND claim_id IS NULL AND lease_until IS NULL))
);

CREATE INDEX scout_jobs_ready ON scout_jobs (status, available_at, created_at);
