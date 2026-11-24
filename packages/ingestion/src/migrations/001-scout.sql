CREATE TABLE signals (
  url TEXT PRIMARY KEY NOT NULL,
  source TEXT NOT NULL,
  title TEXT NOT NULL,
  occurred_at TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  extra_json TEXT NOT NULL CHECK (json_valid(extra_json))
);

CREATE TABLE people (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'pass', 'meet', 'watch')),
  summary TEXT,
  notes TEXT,
  profile_json TEXT NOT NULL CHECK (json_valid(profile_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE person_identifiers (
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  person_id TEXT NOT NULL REFERENCES people (id),
  evidence_url TEXT NOT NULL,
  PRIMARY KEY (kind, value)
);

CREATE TABLE signal_people (
  signal_url TEXT NOT NULL REFERENCES signals (url),
  observation_key TEXT NOT NULL,
  observed_profile_json TEXT NOT NULL CHECK (json_valid(observed_profile_json)),
  person_id TEXT REFERENCES people (id),
  resolution_status TEXT NOT NULL CHECK (resolution_status IN ('linked', 'unresolved', 'conflict')),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (signal_url, observation_key),
  CHECK ((person_id IS NOT NULL) = (resolution_status = 'linked'))
);

CREATE INDEX signal_people_by_person ON signal_people (person_id, signal_url) WHERE person_id IS NOT NULL;
