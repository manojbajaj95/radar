CREATE TABLE scout_follow_up_decisions (
  signal_url TEXT NOT NULL,
  observation_key TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  worth_follow_up INTEGER NOT NULL CHECK (worth_follow_up IN (0, 1)),
  reason TEXT NOT NULL,
  decided_at TEXT NOT NULL,
  PRIMARY KEY (signal_url, observation_key, policy_version),
  FOREIGN KEY (signal_url, observation_key) REFERENCES signal_people (signal_url, observation_key)
);

CREATE TABLE scout_exa_jobs (
  job_key TEXT PRIMARY KEY NOT NULL,
  signal_url TEXT NOT NULL,
  observation_key TEXT NOT NULL,
  person_id TEXT REFERENCES people (id),
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
  requested_at TEXT NOT NULL,
  finished_at TEXT,
  result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json)),
  FOREIGN KEY (signal_url, observation_key) REFERENCES signal_people (signal_url, observation_key)
);
