import { readRadarDatabase } from "./database.ts";

export type SignalFilters = { source?: string; from?: string; through?: string };

export function signalFilterBindings(filters: SignalFilters) {
  return [
    filters.source ?? null,
    filters.from ? `${filters.from}T00:00:00.000Z` : null,
    filters.through ? `${filters.through}T23:59:59.999Z` : null,
  ];
}

const where = `WHERE (?1 IS NULL OR source = ?1)
  AND (?2 IS NULL OR first_seen_at >= ?2)
  AND (?3 IS NULL OR first_seen_at <= ?3)`;

export const signalCountQuery = `SELECT COUNT(*) AS total FROM signals ${where}`;
export const signalSourcesQuery = "SELECT DISTINCT source FROM signals ORDER BY source";
export const signalPageQuery = `
  SELECT url, source, title, occurred_at, first_seen_at,
    (SELECT COUNT(DISTINCT person_id) FROM signal_people WHERE signal_url = signals.url) AS linked_count,
    (SELECT COUNT(*) FROM signal_people WHERE signal_url = signals.url AND resolution_status = 'unresolved') AS unresolved_count,
    (SELECT COUNT(*) FROM signal_people WHERE signal_url = signals.url AND resolution_status = 'conflict') AS conflict_count,
    (SELECT json_group_array(json_object('id', id, 'name', name)) FROM (
      SELECT DISTINCT people.id, people.name
      FROM signal_people JOIN people ON people.id = signal_people.person_id
      WHERE signal_people.signal_url = signals.url
      ORDER BY people.name COLLATE NOCASE, people.id LIMIT 3
    )) AS people_json,
    (SELECT json_group_array(name) FROM (
      SELECT DISTINCT json_extract(observed_profile_json, '$.name') AS name
      FROM signal_people WHERE signal_url = signals.url AND person_id IS NULL
      ORDER BY name COLLATE NOCASE, name
    )) AS observed_names_json
  FROM signals ${where} ORDER BY first_seen_at DESC, url
  LIMIT ?4 OFFSET ?5
`;

export function signalListItem(row: Record<string, unknown>) {
  const observedNames: unknown[] = JSON.parse(String(row.observed_names_json));
  return {
    url: String(row.url),
    source: String(row.source),
    title: String(row.title),
    occurredAt: typeof row.occurred_at === "string" ? row.occurred_at : null,
    firstSeenAt: String(row.first_seen_at),
    linkedCount: Number(row.linked_count),
    unresolvedCount: Number(row.unresolved_count),
    conflictCount: Number(row.conflict_count),
    people: JSON.parse(String(row.people_json)) as { id: string; name: string }[],
    observedNames: observedNames.filter((name): name is string => typeof name === "string" && name !== ""),
  };
}

export function readSignalsPage(path: string, requestedPage: number, pageSize: number, filters: SignalFilters) {
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("Page and page size must be positive integers.");
  }
  return readRadarDatabase(path, (db) => {
    const bindings = signalFilterBindings(filters);
    const total = Number(db.prepare(signalCountQuery).get(...bindings)?.total);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const items = db.prepare(signalPageQuery).all(...bindings, pageSize, (page - 1) * pageSize).map(signalListItem);
    const storedSources = db.prepare(signalSourcesQuery).all().map((row) => String(row.source));
    return { page, pageCount, total, items, storedSources };
  });
}
