CREATE TABLE person_merges (
  previous_id TEXT PRIMARY KEY NOT NULL,
  person_id TEXT NOT NULL REFERENCES people (id),
  evidence_url TEXT NOT NULL,
  merged_at TEXT NOT NULL,
  previous_record_json TEXT NOT NULL CHECK (json_valid(previous_record_json)),
  survivor_before_json TEXT NOT NULL CHECK (json_valid(survivor_before_json)),
  previous_enrichment_json TEXT CHECK (json_valid(previous_enrichment_json))
);
