import type { DatabaseSync } from "node:sqlite";
import { personRecordSchema, personStatusSchema, type PersonRecord, type PersonStatus } from "@boldcap/domain/person";
import { researchBriefSchema, reviewSourceSchema, type ResearchBrief, type ReviewSource } from "@boldcap/domain/research-brief";
import type { ExaPersonResearch } from "@boldcap/research/exa";
import { z } from "zod";
import { readRadarDatabase } from "./database.ts";
import { identifierOwnerQuery, publicPersonIdentifier } from "./person-identifiers.ts";
import { readPersonEnrichment } from "./person-research.ts";

type PersonListItem = {
  id: string;
  name: string;
  status: PersonStatus;
  signalCount: number;
};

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
  const identifier = publicPersonIdentifier(query);
  return readRadarDatabase(path, (db) => {
    const rows = identifier
      ? db.prepare(identifierOwnerQuery).all(identifier.kind, identifier.value)
      : db.prepare(`
        SELECT id, name, status FROM people
        WHERE instr(lower(name), lower(?)) > 0
        ORDER BY name = ? COLLATE NOCASE DESC, instr(lower(name), lower(?)), name COLLATE NOCASE, id
        LIMIT ?
      `).all(query, query, query, limit);
    return rows.map((row) => ({
      id: String(row.id), name: String(row.name), status: personStatusSchema.parse(row.status),
    }));
  }) ?? [];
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

function readProfile(db: DatabaseSync, id: string, version: number): PersonProfile | null {
  const row = db.prepare("SELECT * FROM people WHERE id = ?").get(id);
  if (!row) return null;

  const person = personRecordSchema.parse({
    ...JSON.parse(String(row.profile_json)),
    id: row.id,
    name: row.name,
    status: row.status,
    summary: row.summary ?? undefined,
    notes: row.notes ?? undefined,
  });
  const identifiers = db.prepare(`
    SELECT kind, value, evidence_url FROM person_identifiers WHERE person_id = ? ORDER BY kind, value
  `).all(id).map((identifier) => ({
    kind: String(identifier.kind),
    value: String(identifier.value),
    evidenceUrl: String(identifier.evidence_url),
  }));
  const signals = db.prepare(`
    SELECT signals.url, signals.source, signals.title, signals.occurred_at,
           MIN(signal_people.first_seen_at) AS first_linked_at
    FROM signal_people JOIN signals ON signals.url = signal_people.signal_url
    WHERE signal_people.person_id = ?
    GROUP BY signals.url
    ORDER BY first_linked_at DESC, signals.url
  `).all(id).map((signal) => ({
    url: String(signal.url),
    source: String(signal.source),
    title: String(signal.title),
    occurredAt: typeof signal.occurred_at === "string" ? signal.occurred_at : null,
    firstLinkedAt: String(signal.first_linked_at),
  }));

  const reviews = version >= 2 ? db.prepare(`
    SELECT id, reviewed_at, approved_at, approved_by, profile_json FROM founder_reviews
    WHERE person_id = ? ORDER BY approved_at DESC, id
  `).all(id).map((review) => ({
    id: String(review.id),
    reviewedAt: String(review.reviewed_at),
    approvedAt: String(review.approved_at),
    approvedBy: String(review.approved_by),
    profileJson: String(review.profile_json),
  })) : [];

  return {
    ...person, createdAt: String(row.created_at), updatedAt: String(row.updated_at),
    identifiers, signals, reviews, researchBrief: latestResearchBrief(reviews),
    enrichmentFindings: readPersonEnrichment(db, version, id)?.findings ?? [],
  };
}

export function readPeoplePage(path: string, requestedPage: number, pageSize: number, personId?: string): {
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
  return readRadarDatabase(path, (db, version) => {
    const total = Number(db.prepare("SELECT COUNT(*) AS total FROM people").get()?.total);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const items = db.prepare(`
      SELECT id, name, status, (
        SELECT COUNT(DISTINCT signal_url) FROM signal_people WHERE person_id = people.id
      ) AS signal_count
      FROM people
      ORDER BY name COLLATE NOCASE, id
      LIMIT ? OFFSET ?
    `).all(pageSize, (page - 1) * pageSize).map((row) => ({
      id: String(row.id),
      name: String(row.name),
      status: personStatusSchema.parse(row.status),
      signalCount: Number(row.signal_count),
    }));
    const profile = personId ? readProfile(db, personId, version) : null;
    return { databaseAvailable: true, page, pageCount, total, items, profile };
  }) ?? { databaseAvailable: false, page: 1, pageCount: 1, total: 0, items: [], profile: null };
}
