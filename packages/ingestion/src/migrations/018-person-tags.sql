ALTER TABLE people ADD COLUMN auto_tags TEXT CHECK (auto_tags IS NULL OR json_valid(auto_tags));
ALTER TABLE people ADD COLUMN tag_overrides TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(tag_overrides));
CREATE INDEX people_pending_tags ON people(created_at DESC, id) WHERE auto_tags IS NULL;

CREATE TRIGGER refresh_profile_tags AFTER UPDATE OF summary, profile_json ON people
WHEN NEW.summary IS NOT OLD.summary OR NEW.profile_json IS NOT OLD.profile_json
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.id;
END;

CREATE TRIGGER refresh_signal_tags AFTER INSERT ON signal_people WHEN NEW.person_id IS NOT NULL
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.person_id;
END;
CREATE TRIGGER refresh_link_tags AFTER UPDATE OF person_id ON signal_people WHEN NEW.person_id IS NOT OLD.person_id
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id IN (NEW.person_id, OLD.person_id);
END;

CREATE TRIGGER refresh_person_exa_enrichments_insert AFTER INSERT ON person_exa_enrichments
WHEN NEW.person_id IS NOT NULL AND NEW.result_json IS NOT NULL
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.person_id;
END;

CREATE TRIGGER refresh_person_exa_enrichments_update AFTER UPDATE OF result_json, person_id ON person_exa_enrichments
WHEN NEW.person_id IS NOT NULL AND NEW.result_json IS NOT NULL
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.person_id;
END;

CREATE TRIGGER refresh_scout_author_enrichments_insert AFTER INSERT ON scout_author_enrichments
WHEN NEW.person_id IS NOT NULL AND NEW.result_json IS NOT NULL
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.person_id;
END;

CREATE TRIGGER refresh_scout_author_enrichments_update AFTER UPDATE OF result_json, person_id ON scout_author_enrichments
WHEN NEW.person_id IS NOT NULL AND NEW.result_json IS NOT NULL
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.person_id;
END;

CREATE TRIGGER refresh_scout_exa_jobs_insert AFTER INSERT ON scout_exa_jobs
WHEN NEW.person_id IS NOT NULL AND NEW.result_json IS NOT NULL
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.person_id;
END;

CREATE TRIGGER refresh_scout_exa_jobs_update AFTER UPDATE OF result_json, person_id ON scout_exa_jobs
WHEN NEW.person_id IS NOT NULL AND NEW.result_json IS NOT NULL
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.person_id;
END;

CREATE TRIGGER refresh_title_tags AFTER UPDATE OF title ON signals WHEN NEW.title IS NOT OLD.title
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id IN (SELECT person_id FROM signal_people WHERE signal_url = NEW.url);
END;

CREATE TRIGGER refresh_removed_signal_tags AFTER DELETE ON signal_people WHEN OLD.person_id IS NOT NULL
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = OLD.person_id;
END;
