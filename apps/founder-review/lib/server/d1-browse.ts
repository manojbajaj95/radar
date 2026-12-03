import type { D1Database } from "@cloudflare/workers-types";
import {
  peoplePageQuery, personListItem, personProfileFromRows, profileIdentifiers, profileReviews, profileSignals,
} from "@boldcap/ingestion/people";
import {
  signalCountQuery, signalFilterBindings, signalListItem, signalPageQuery, signalSourcesQuery, type SignalFilters,
} from "@boldcap/ingestion/signals";
import { exaPersonResearchSchema } from "@boldcap/research/exa";

async function readD1Profile(db: D1Database, id: string) {
  const [people, identifiers, signals, reviews, enrichments] = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT * FROM people WHERE id = ?").bind(id),
    db.prepare(profileIdentifiers).bind(id),
    db.prepare(profileSignals).bind(id),
    db.prepare(profileReviews(false)).bind(id),
    db.prepare(`
      SELECT result_json FROM (
        SELECT result_json, 1 AS priority, '' AS researched_at
        FROM person_exa_enrichments WHERE person_id = ?1 AND status = 'completed'
        UNION ALL
        SELECT result_json, 2 AS priority, '' AS researched_at
        FROM scout_exa_jobs WHERE job_key = ?2 AND status = 'completed'
        UNION ALL
        SELECT result_json, 3 AS priority, researched_at
        FROM scout_author_enrichments WHERE person_id = ?1 AND approved_profile_url IS NOT NULL
          AND json_extract(result_json, '$.exaIdentityStatus') = 'matched'
        ORDER BY priority, researched_at DESC LIMIT 3
      )
    `).bind(id, JSON.stringify(["person", id])),
  ]);
  const [person] = people.results;
  if (!person) return null;
  const data = enrichments.results.flatMap(({ result_json }) =>
    typeof result_json === "string" ? exaPersonResearchSchema.safeParse(JSON.parse(result_json)).data ?? [] : [],
  ).find(({ exaIdentityStatus }) => exaIdentityStatus === "matched");
  return personProfileFromRows(person, identifiers.results, signals.results, reviews.results, data?.findings);
}

export async function readD1PeoplePage(db: D1Database, requestedPage: number, pageSize: number, personId?: string) {
  const total = Number(await db.prepare("SELECT COUNT(*) AS total FROM people").first<number>("total"));
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const [items, profile] = await Promise.all([
    db.prepare(peoplePageQuery).bind(pageSize, (page - 1) * pageSize).all(),
    personId ? readD1Profile(db, personId) : null,
  ]);
  return { databaseAvailable: true, total, pageCount, page, items: items.results.map(personListItem), profile };
}

export async function readD1SignalsPage(db: D1Database, requestedPage: number, pageSize: number, filters: SignalFilters) {
  const bindings = signalFilterBindings(filters);
  const total = Number(await db.prepare(signalCountQuery).bind(...bindings).first<number>("total"));
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const [items, sources] = await db.batch<Record<string, unknown>>([
    db.prepare(signalPageQuery).bind(...bindings, pageSize, (page - 1) * pageSize),
    db.prepare(signalSourcesQuery),
  ]);
  return {
    total, pageCount, page, items: items.results.map(signalListItem),
    storedSources: sources.results.map(({ source }) => String(source)),
  };
}
