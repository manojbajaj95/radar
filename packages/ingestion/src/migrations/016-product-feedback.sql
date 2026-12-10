CREATE TABLE product_feedback (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('bug', 'idea', 'enhancement', 'other')),
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'backlog' CHECK (status IN ('backlog', 'in_progress', 'done')),
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  deleted_by TEXT
) STRICT;

CREATE INDEX product_feedback_active_created ON product_feedback (created_at DESC, id) WHERE deleted_at IS NULL;

CREATE TABLE product_feedback_comments (
  id TEXT PRIMARY KEY NOT NULL,
  feedback_id TEXT NOT NULL REFERENCES product_feedback(id),
  body TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX product_feedback_comments_order ON product_feedback_comments (feedback_id, created_at, id);
