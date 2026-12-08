CREATE TABLE scout_job_children (
  collection_id TEXT NOT NULL REFERENCES scout_jobs (id),
  enrichment_id TEXT NOT NULL REFERENCES scout_jobs (id),
  PRIMARY KEY (collection_id, enrichment_id)
);
