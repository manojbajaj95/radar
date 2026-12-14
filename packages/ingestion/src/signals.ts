import { readRadarDatabase } from "./database.ts";

export type SignalFilters = { source?: string; from?: string; through?: string };

export function signalFilterBindings(filters: SignalFilters) {
  return [
    filters.source ?? null,
    filters.from ? `${filters.from}T00:00:00.000Z` : null,
    filters.through ? `${filters.through}T23:59:59.999Z` : null,
  ];
}

// Exclude legacy profiles whose only name is an account login as well as pending observations.
const linkedProfiles = `
  SELECT DISTINCT sp.signal_url, p.id, p.name
  FROM signal_people sp JOIN people p ON p.id = sp.person_id
  WHERE sp.person_id IS NOT NULL AND trim(p.name) <> '' AND p.name NOT LIKE '@%'
    AND lower(trim(p.name)) NOT IN ('unknown', 'anonymous', 'unnamed', 'n/a', '[deleted]')
    AND p.id IN (SELECT i.person_id FROM person_identifiers i JOIN people owner ON owner.id = i.person_id
      GROUP BY i.person_id HAVING MAX(i.value = trim(owner.name) COLLATE NOCASE) = 0)
    AND NOT EXISTS (SELECT 1 FROM json_each(p.profile_json, '$.links') l
      WHERE json_extract(l.value, '$.url') = ('https://news.ycombinator.com/user?id=' || p.name) COLLATE NOCASE)
`;
const where = `WHERE (?1 IS NULL OR source = ?1)
  AND (?2 IS NULL OR first_seen_at >= ?2)
  AND (?3 IS NULL OR first_seen_at <= ?3)`;

export const signalCountQuery = `
  WITH profiles AS (${linkedProfiles})
  SELECT COUNT(DISTINCT url) AS total, COUNT(DISTINCT profiles.id) AS people
  FROM signals JOIN profiles ON profiles.signal_url = signals.url ${where}`;
export const signalSourcesQuery = `
  WITH profiles AS (${linkedProfiles})
  SELECT source, COUNT(DISTINCT profiles.id) AS people FROM signals
  LEFT JOIN profiles ON profiles.signal_url = signals.url
  WHERE (?1 IS NULL OR first_seen_at >= ?1) AND (?2 IS NULL OR first_seen_at <= ?2)
  GROUP BY source ORDER BY source`;
export const signalPageQuery = `
  WITH profiles AS (${linkedProfiles})
  SELECT url, source, title, occurred_at, first_seen_at,
    json_group_array(json_object('id', id, 'name', name) ORDER BY name COLLATE NOCASE, id) AS people_json
  FROM signals JOIN profiles ON profiles.signal_url = signals.url ${where}
  GROUP BY url ORDER BY first_seen_at DESC, url LIMIT ?4 OFFSET ?5
`;

export function signalListItem(row: Record<string, unknown>) {
  return {
    url: String(row.url),
    source: String(row.source),
    title: String(row.title),
    occurredAt: typeof row.occurred_at === "string" ? row.occurred_at : null,
    firstSeenAt: String(row.first_seen_at),
    people: JSON.parse(String(row.people_json)) as { id: string; name: string }[],
  };
}

export function readSignalsPage(path: string, requestedPage: number, pageSize: number, filters: SignalFilters) {
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("Page and page size must be positive integers.");
  }
  return readRadarDatabase(path, (db) => {
    const bindings = signalFilterBindings(filters);
    const counts = db.prepare(signalCountQuery).get(...bindings)!;
    const total = Number(counts.total);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const items = db.prepare(signalPageQuery).all(...bindings, pageSize, (page - 1) * pageSize).map(signalListItem);
    const sourceCounts = new Map(db.prepare(signalSourcesQuery).all(...bindings.slice(1)).map((row) => [String(row.source), Number(row.people)]));
    return { page, pageCount, total, people: Number(counts.people), items, sourceCounts };
  });
}
