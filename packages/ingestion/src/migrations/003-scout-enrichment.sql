CREATE TABLE scout_author_enrichments (
  signal_url TEXT NOT NULL,
  observation_key TEXT NOT NULL,
  researched_at TEXT NOT NULL,
  result_json TEXT NOT NULL CHECK (json_valid(result_json)),
  approved_profile_url TEXT,
  person_id TEXT REFERENCES people (id),
  PRIMARY KEY (signal_url, observation_key, researched_at),
  FOREIGN KEY (signal_url, observation_key) REFERENCES signal_people (signal_url, observation_key)
);
