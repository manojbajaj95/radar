CREATE TABLE pipeline_stage_changes (
  id INTEGER PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id),
  previous_stage TEXT NOT NULL CHECK (previous_stage IN ('new', 'meet', 'watch', 'pass')),
  stage TEXT NOT NULL CHECK (stage IN ('new', 'meet', 'watch', 'pass') AND stage <> previous_stage),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human', 'radar')),
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  feedback TEXT NOT NULL CHECK (length(trim(feedback)) BETWEEN 1 AND 1000),
  recorded_at TEXT NOT NULL,
  founder_review_id TEXT REFERENCES founder_reviews (id),
  CHECK ((actor_kind = 'radar') = (founder_review_id IS NOT NULL))
);

CREATE INDEX pipeline_stage_changes_by_person ON pipeline_stage_changes (person_id, id DESC);
