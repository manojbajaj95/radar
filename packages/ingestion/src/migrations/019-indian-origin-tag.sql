CREATE TRIGGER refresh_name_tags AFTER UPDATE OF name ON people
WHEN NEW.name IS NOT OLD.name
BEGIN
  UPDATE people SET auto_tags = NULL WHERE id = NEW.id;
END;

UPDATE people SET auto_tags = NULL;
