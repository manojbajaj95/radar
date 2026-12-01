CREATE TABLE chat_threads (
  id TEXT PRIMARY KEY NOT NULL,
  person_id TEXT REFERENCES people (id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  messages_json TEXT NOT NULL CHECK (json_valid(messages_json)),
  revision INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
