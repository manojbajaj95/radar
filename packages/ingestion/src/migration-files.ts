export const radarMigrationFiles = [
  ["001-scout.sql", new URL("./migrations/001-scout.sql", import.meta.url)],
  ["002-founder-reviews.sql", new URL("./migrations/002-founder-reviews.sql", import.meta.url)],
  ["003-scout-enrichment.sql", new URL("./migrations/003-scout-enrichment.sql", import.meta.url)],
  ["004-scout-runs.sql", new URL("./migrations/004-scout-runs.sql", import.meta.url)],
  ["005-follow-up.sql", new URL("./migrations/005-follow-up.sql", import.meta.url)],
  ["006-person-enrichment.sql", new URL("./migrations/006-person-enrichment.sql", import.meta.url)],
  ["007-chat-threads.sql", new URL("./migrations/007-chat-threads.sql", import.meta.url)],
  ["008-backfill-research-status.sql", new URL("./migrations/008-backfill-research-status.sql", import.meta.url)],
] as const;
