-- Replace the status column in place to preserve foreign keys to people.
ALTER TABLE people ADD COLUMN replacement_status TEXT NOT NULL DEFAULT 'new'
  CHECK (replacement_status IN ('new', 'must_meet', 'meet', 'watch', 'pass'));
UPDATE people SET replacement_status = status WHERE status <> 'new';
ALTER TABLE people DROP COLUMN status;
ALTER TABLE people RENAME COLUMN replacement_status TO status;

CREATE TABLE pipeline_stage_changes_replacement (
  id INTEGER PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id),
  previous_stage TEXT NOT NULL CHECK (previous_stage IN ('new', 'must_meet', 'meet', 'watch', 'pass')),
  stage TEXT NOT NULL CHECK (stage IN ('new', 'must_meet', 'meet', 'watch', 'pass') AND stage <> previous_stage),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('human', 'radar')),
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  feedback TEXT NOT NULL CHECK (length(trim(feedback)) BETWEEN 1 AND 1000),
  recorded_at TEXT NOT NULL,
  founder_review_id TEXT REFERENCES founder_reviews (id),
  CHECK ((actor_kind = 'radar') = (founder_review_id IS NOT NULL))
);

INSERT INTO pipeline_stage_changes_replacement
  (id, person_id, previous_stage, stage, actor_kind, actor_id, actor_name, feedback, recorded_at, founder_review_id)
SELECT id, person_id, previous_stage, stage, actor_kind, actor_id, actor_name, feedback, recorded_at, founder_review_id
FROM pipeline_stage_changes;

DROP TABLE pipeline_stage_changes;
ALTER TABLE pipeline_stage_changes_replacement RENAME TO pipeline_stage_changes;
CREATE INDEX pipeline_stage_changes_by_person ON pipeline_stage_changes (person_id, id DESC);
