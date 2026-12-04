import type { D1Database } from "@cloudflare/workers-types";
import type { PersonStatus } from "@boldcap/domain/person";
import {
  peopleListQueries, personListItem, personProfileFromRows, profileIdentifiers, profileReviews, profileSignals, type PeopleDateRange,
} from "@boldcap/ingestion/people";
import {
  signalCountQuery, signalFilterBindings, signalListItem, signalPageQuery, signalSourcesQuery, type SignalFilters,
} from "@boldcap/ingestion/signals";
import { d1EnrichmentFromRows, d1EnrichmentStatement } from "@boldcap/ingestion/d1-research";

export async function readD1Profile(db: D1Database, id: string, reviewId?: string) {
  const [people, identifiers, signals, reviews, enrichments] = await db.batch<Record<string, unknown>>([
    db.prepare("SELECT * FROM people WHERE id = ?").bind(id),
    db.prepare(profileIdentifiers).bind(id),
    db.prepare(profileSignals).bind(id),
    db.prepare(profileReviews(Boolean(reviewId))).bind(...(reviewId ? [id, reviewId] : [id])),
    d1EnrichmentStatement(db, id),
  ]);
  const [person] = people.results;
  if (!person) return null;
  const data = d1EnrichmentFromRows(enrichments.results);
  return personProfileFromRows(person, identifiers.results, signals.results, reviews.results, data?.findings);
}

export async function readD1PeoplePage(
  db: D1Database, requestedPage: number, pageSize: number, personId?: string, status?: PersonStatus, dateRange?: PeopleDateRange,
) {
  const { bindings, countQuery, pageQuery } = peopleListQueries(status, dateRange);
  const total = Number(await db.prepare(countQuery).bind(...bindings).first<number>("total"));
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const [items, profile] = await Promise.all([
    db.prepare(pageQuery).bind(...bindings, pageSize, (page - 1) * pageSize).all(),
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
