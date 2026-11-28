import { readRadarDatabase } from "./database.ts";

type SignalFilters = { source?: string; from?: string; through?: string };

export function readSignalsPage(path: string, requestedPage: number, pageSize: number, filters: SignalFilters) {
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("Page and page size must be positive integers.");
  }
  return readRadarDatabase(path, (db) => {
    const bindings = {
      source: filters.source ?? null,
      start: filters.from ? `${filters.from}T00:00:00.000Z` : null,
      end: filters.through ? `${filters.through}T23:59:59.999Z` : null,
    };
    const where = `WHERE (:source IS NULL OR source = :source)
      AND (:start IS NULL OR first_seen_at >= :start)
      AND (:end IS NULL OR first_seen_at <= :end)`;
    const total = Number(db.prepare(`SELECT COUNT(*) AS total FROM signals ${where}`).get(bindings)?.total);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const findPeople = db.prepare(`
      SELECT DISTINCT people.id, people.name
      FROM signal_people JOIN people ON people.id = signal_people.person_id
      WHERE signal_people.signal_url = ?
      ORDER BY people.name COLLATE NOCASE, people.id LIMIT 3
    `);
    const findObservedNames = db.prepare(`
      SELECT DISTINCT json_extract(observed_profile_json, '$.name') AS name
      FROM signal_people WHERE signal_url = ? AND person_id IS NULL
      ORDER BY name COLLATE NOCASE, name
    `);
    const items = db.prepare(`
      SELECT url, source, title, occurred_at, first_seen_at,
        (SELECT COUNT(DISTINCT person_id) FROM signal_people WHERE signal_url = signals.url) AS linked_count,
        (SELECT COUNT(*) FROM signal_people WHERE signal_url = signals.url AND resolution_status = 'unresolved') AS unresolved_count,
        (SELECT COUNT(*) FROM signal_people WHERE signal_url = signals.url AND resolution_status = 'conflict') AS conflict_count
      FROM signals ${where} ORDER BY first_seen_at DESC, url
      LIMIT :limit OFFSET :offset
    `).all({ ...bindings, limit: pageSize, offset: (page - 1) * pageSize }).map((row) => ({
      url: String(row.url),
      source: String(row.source),
      title: String(row.title),
      occurredAt: typeof row.occurred_at === "string" ? row.occurred_at : null,
      firstSeenAt: String(row.first_seen_at),
      linkedCount: Number(row.linked_count),
      unresolvedCount: Number(row.unresolved_count),
      conflictCount: Number(row.conflict_count),
      people: findPeople.all(String(row.url)).map((person) => ({ id: String(person.id), name: String(person.name) })),
      observedNames: findObservedNames.all(String(row.url)).flatMap(({ name }) => typeof name === "string" && name ? [name] : []),
    }));
    const storedSources = db.prepare("SELECT DISTINCT source FROM signals ORDER BY source").all().map((row) => String(row.source));

    return { page, pageCount, total, items, storedSources };
  });
}
