CREATE TABLE person_exa_enrichments (
  person_id TEXT PRIMARY KEY REFERENCES people (id),
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  claim_id TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  finished_at TEXT,
  result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json))
);
