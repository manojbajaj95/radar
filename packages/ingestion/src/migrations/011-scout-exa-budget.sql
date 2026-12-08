CREATE TABLE scout_exa_daily_usage (
  day TEXT PRIMARY KEY NOT NULL,
  requests INTEGER NOT NULL CHECK (requests > 0)
);
