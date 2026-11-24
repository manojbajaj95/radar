CREATE TABLE founder_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  person_id TEXT NOT NULL REFERENCES people (id),
  reviewed_at TEXT NOT NULL,
  approved_at TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  profile_json TEXT NOT NULL CHECK (json_valid(profile_json))
);

CREATE INDEX founder_reviews_by_person ON founder_reviews (person_id, approved_at DESC, id);
