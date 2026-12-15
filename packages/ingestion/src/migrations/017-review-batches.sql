CREATE INDEX person_identifiers_by_person ON person_identifiers(person_id, kind);

CREATE TABLE review_batches (
  id INTEGER PRIMARY KEY,
  requested_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0
);

-- Keep the original ID after a merge. A missing target is skipped, never redirected.
CREATE TABLE review_jobs (
  review_id TEXT PRIMARY KEY,
  batch_id INTEGER NOT NULL REFERENCES review_batches(id),
  person_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued','running','saved','failed','skipped')),
  lease_until INTEGER,
  UNIQUE(batch_id, person_id)
);
CREATE UNIQUE INDEX one_active_review ON review_jobs(person_id) WHERE state IN ('queued','running');
CREATE INDEX review_jobs_state ON review_jobs(state, batch_id);
CREATE TABLE review_daily_usage (day TEXT PRIMARY KEY, starts INTEGER NOT NULL);
