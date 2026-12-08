import type { DatabaseSync } from "node:sqlite";
import { personRecordSchema, personStatusSchema, type PersonRecord, type PersonStatus } from "@boldcap/domain/person";
import { researchBriefSchema, reviewSourceSchema, type ResearchBrief, type ReviewSource } from "@boldcap/domain/research-brief";
import type { ExaPersonResearch } from "@boldcap/research/exa";
import { z } from "zod";
import { readRadarDatabase } from "./database.ts";
import { peopleSearchStatement, readPeopleSearchResult } from "./people-search.ts";
import { readPersonEnrichment } from "./person-research.ts";
import { canonicalPersonId } from "./person-merges.ts";

type PersonListItem = {
  id: string;
  name: string;
  status: PersonStatus;
  createdAt: string;
  signalCount: number;
};

export type PeopleDateRange = { from: string; before: string };

const savedResearchBriefSchema = z.object({
  researchBrief: researchBriefSchema,
  sources: z.array(reviewSourceSchema),
});

export type PersonProfile = PersonRecord & {
  createdAt: string;
  updatedAt: string;
  identifiers: { kind: string; value: string; evidenceUrl: string }[];
  signals: { url: string; source: string; title: string; occurredAt: string | null; firstLinkedAt: string }[];
  enrichmentFindings: ExaPersonResearch["findings"];
  reviews: { id: string; reviewedAt: string; approvedAt: string; approvedBy: string; profileJson: string }[];
  researchBrief?: ResearchBrief & {
    reviewId: string; savedAt: string; reviewedAt: string; approvedBy: string; sources: ReviewSource[];
  };
};

export function searchRadarPeople(path: string, query: string, limit: number) {
  const { sql, params } = peopleSearchStatement(query, limit);
  return readRadarDatabase(path, (db) => db.prepare(sql).all(...params).map(readPeopleSearchResult)) ?? [];
}

function latestResearchBrief(reviews: PersonProfile["reviews"]): PersonProfile["researchBrief"] {
  for (const review of reviews) {
    const result = savedResearchBriefSchema.safeParse(JSON.parse(review.profileJson));
    if (result.success) {
      return {
        ...result.data.researchBrief,
        sources: result.data.sources,
        reviewId: review.id,
        savedAt: review.approvedAt,
        reviewedAt: review.reviewedAt,
        approvedBy: review.approvedBy,
      };
    }
  }
}

function readProfile(db: DatabaseSync, requestedId: string, version: number, reviewId?: string): PersonProfile | null {
  const id = canonicalPersonId(db, version, requestedId);
  const row = db.prepare("SELECT * FROM people WHERE id = ?").get(id);
  if (!row) return null;

  const identifiers = db.prepare(profileIdentifiers).all(id);
  const signals = db.prepare(profileSignals).all(id);
  const reviews = version >= 2
    ? db.prepare(profileReviews(Boolean(reviewId))).all(...(reviewId ? [id, reviewId] : [id]))
    : [];
  return personProfileFromRows(row, identifiers, signals, reviews, readPersonEnrichment(db, version, id)?.findings);
}

export const profileIdentifiers = `
  SELECT kind, value, evidence_url FROM person_identifiers WHERE person_id = ? ORDER BY kind, value
`;

export const profileSignals = `
  SELECT signals.url, signals.source, signals.title, signals.occurred_at,
         MIN(signal_people.first_seen_at) AS first_linked_at
  FROM signal_people JOIN signals ON signals.url = signal_people.signal_url
  WHERE signal_people.person_id = ?
  GROUP BY signals.url
  ORDER BY first_linked_at DESC, signals.url
`;

export function profileReviews(filterByReview: boolean) {
  return `
    SELECT id, reviewed_at, approved_at, approved_by, profile_json FROM founder_reviews
    WHERE person_id = ? ${filterByReview ? "AND id = ?" : ""}
    ORDER BY approved_at DESC, id
  `;
}

type Row = Record<string, unknown>;

export function personProfileFromRows(
  row: Row, identifiers: Row[], signals: Row[], reviewRows: Row[],
  enrichmentFindings: PersonProfile["enrichmentFindings"] = [],
): PersonProfile {
  const person = personRecordSchema.parse({
    ...JSON.parse(String(row.profile_json)),
    id: row.id,
    name: row.name,
    status: row.status,
    summary: row.summary ?? undefined,
    notes: row.notes ?? undefined,
  });
  const reviews = reviewRows.map((review) => ({
    id: String(review.id),
    reviewedAt: String(review.reviewed_at),
    approvedAt: String(review.approved_at),
    approvedBy: String(review.approved_by),
    profileJson: String(review.profile_json),
  }));
  return {
    ...person,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    identifiers: identifiers.map((identifier) => ({
      kind: String(identifier.kind),
      value: String(identifier.value),
      evidenceUrl: String(identifier.evidence_url),
    })),
    signals: signals.map((signal) => ({
      url: String(signal.url),
      source: String(signal.source),
      title: String(signal.title),
      occurredAt: typeof signal.occurred_at === "string" ? signal.occurred_at : null,
      firstLinkedAt: String(signal.first_linked_at),
    })),
    reviews,
    researchBrief: latestResearchBrief(reviews),
    enrichmentFindings,
  };
}

export function peopleListQueries(status?: PersonStatus, dateRange?: PeopleDateRange) {
  const conditions: string[] = [];
  const bindings: string[] = [];
  if (status) {
    conditions.push("status = ?");
    bindings.push(status);
  }
  if (dateRange) {
    conditions.push("created_at >= ? AND created_at < ?");
    bindings.push(dateRange.from, dateRange.before);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  return {
    bindings,
    countQuery: `SELECT COUNT(*) AS total FROM people ${where}`,
    pageQuery: `
      SELECT id, name, status, created_at, (
        SELECT COUNT(DISTINCT signal_url) FROM signal_people WHERE person_id = people.id
      ) AS signal_count
      FROM people
      ${where}
      ORDER BY name COLLATE NOCASE, id
      LIMIT ? OFFSET ?
    `,
  };
}

export function personListItem(row: Row): PersonListItem {
  return {
    id: String(row.id),
    name: String(row.name),
    status: personStatusSchema.parse(row.status),
    createdAt: String(row.created_at),
    signalCount: Number(row.signal_count),
  };
}

export function readPersonProfileForReview(path: string, personId: string, reviewId: string) {
  return readRadarDatabase(path, (db, version) => readProfile(db, personId, version, reviewId));
}

export function readPeoplePage(
  path: string, requestedPage: number, pageSize: number, personId?: string, status?: PersonStatus, dateRange?: PeopleDateRange,
): {
  databaseAvailable: boolean;
  page: number;
  pageCount: number;
  total: number;
  items: PersonListItem[];
  profile: PersonProfile | null;
} {
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("Page and page size must be positive integers.");
  }
  const { bindings, countQuery, pageQuery } = peopleListQueries(status, dateRange);
  return readRadarDatabase(path, (db, version) => {
    const total = Number(db.prepare(countQuery).get(...bindings)?.total);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const items = db.prepare(pageQuery).all(...bindings, pageSize, (page - 1) * pageSize).map(personListItem);
    const profile = personId ? readProfile(db, personId, version) : null;
    return { databaseAvailable: true, page, pageCount, total, items, profile };
  }) ?? { databaseAvailable: false, page: 1, pageCount: 1, total: 0, items: [], profile: null };
}
