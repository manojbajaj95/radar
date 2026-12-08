CREATE TABLE human_reviews (
  id INTEGER PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people (id),
  status TEXT NOT NULL CHECK (status IN ('needs_review', 'seen')),
  reviewer_id TEXT NOT NULL,
  reviewer_name TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);

CREATE INDEX human_reviews_by_person ON human_reviews (person_id, id DESC);

CREATE TABLE human_review_feedback (
  review_id INTEGER PRIMARY KEY REFERENCES human_reviews (id),
  feedback TEXT NOT NULL CHECK (length(trim(feedback)) BETWEEN 1 AND 1000)
);
