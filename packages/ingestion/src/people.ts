import type { DatabaseSync } from "node:sqlite";
import {
  humanReviewStatusSchema, personRecordSchema, personStatusSchema,
  type HumanReviewStatus, type PersonRecord, type PersonStatus,
} from "@boldcap/domain/person";
import { decisionsSchema, expandDomains, groups, type Tags } from "@boldcap/domain/tags";
import { savedResearchBriefSchema, reviewSourceSchema, type SavedResearchBrief, type ReviewSource } from "@boldcap/domain/research-brief";
import type { ExaPersonResearch } from "@boldcap/research/exa";
import { z } from "zod";
import { assertRadarSchema, readRadarDatabase, writeRadarDatabase } from "./database.ts";
import { peopleSearchStatement, readPeopleSearchResult } from "./people-search.ts";
import { readPersonEnrichment } from "./person-research.ts";
import { canonicalPersonId } from "./person-merges.ts";

type PersonListItem = {
  id: string;
  name: string;
  status: PersonStatus;
  humanReviewStatus: HumanReviewStatus;
  createdAt: string;
  signalCount: number;
};

export type PeopleDateRange = { from: string; before: string };
export const peopleSortSchema = z.enum(["newest", "meet_first", "recent_signal", "signals", "name"]);
export type PeopleSort = z.infer<typeof peopleSortSchema>;

const humanReviewSchemaVersion = 14;
const pipelineStageSchemaVersion = 15;

type HumanReview = {
  id: number;
  status: HumanReviewStatus;
  reviewerName: string;
  recordedAt: string;
};

type Reviewer = { reviewerId: string; reviewerName: string; feedback: string };
type StageActor =
  | { kind: "human"; id: string; name: string }
  | { kind: "radar"; id: string; name: string; reviewId: string };

function latestHumanReview(db: DatabaseSync, personId: string) {
  return db.prepare("SELECT id, status FROM human_reviews WHERE person_id = ? ORDER BY id DESC LIMIT 1").get(personId);
}

function appendHumanReview(db: DatabaseSync, personId: string, status: HumanReviewStatus, reviewer: Reviewer, recordedAt: string) {
  const { lastInsertRowid } = db.prepare(`
    INSERT INTO human_reviews (person_id, status, reviewer_id, reviewer_name, recorded_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(personId, status, reviewer.reviewerId, reviewer.reviewerName, recordedAt);
  db.prepare("INSERT INTO human_review_feedback (review_id, feedback) VALUES (?, ?)").run(lastInsertRowid, reviewer.feedback);
}

export function appendPipelineStageChange(db: DatabaseSync, change: {
  personId: string;
  previousStage: PersonStatus;
  stage: PersonStatus;
  actor: StageActor;
  feedback: string;
  recordedAt: string;
}) {
  const { personId, previousStage, stage, actor, feedback, recordedAt } = change;
  if (previousStage === stage) return;
  db.prepare(`
    INSERT INTO pipeline_stage_changes
      (person_id, previous_stage, stage, actor_kind, actor_id, actor_name, feedback, recorded_at, founder_review_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(personId, previousStage, stage, actor.kind, actor.id, actor.name, feedback, recordedAt,
    actor.kind === "radar" ? actor.reviewId : null);
  db.prepare("UPDATE people SET status = ?, updated_at = MAX(updated_at, ?) WHERE id = ?").run(stage, recordedAt, personId);
}

export function recordHumanPipelineStage(path: string, input: Reviewer & {
  personId: string;
  expectedChangeId: number | null;
  expectedStage: PersonStatus;
  stage: PersonStatus;
}) {
  return writeRadarDatabase(path, (db) => {
    const personId = canonicalPersonId(db, assertRadarSchema(db), input.personId);
    const person = db.prepare("SELECT status FROM people WHERE id = ?").get(personId);
    if (!person) return "missing";
    const latest = db.prepare("SELECT id FROM pipeline_stage_changes WHERE person_id = ? ORDER BY id DESC LIMIT 1").get(personId);
    if ((latest?.id ?? null) !== input.expectedChangeId || person.status !== input.expectedStage || person.status === input.stage) {
      return "conflict";
    }
    const recordedAt = new Date().toISOString();
    appendPipelineStageChange(db, {
      personId, previousStage: input.expectedStage, stage: input.stage, feedback: input.feedback, recordedAt,
      actor: { kind: "human", id: input.reviewerId, name: input.reviewerName },
    });
    if (latestHumanReview(db, personId)?.status !== "seen") appendHumanReview(db, personId, "seen", input, recordedAt);
    return "saved";
  });
}

function readPipelineStageChanges(db: DatabaseSync, personId: string) {
  return db.prepare(`
    SELECT id, previous_stage, stage, actor_name, feedback, recorded_at, founder_review_id
    FROM pipeline_stage_changes WHERE person_id = ? ORDER BY id DESC
  `).all(personId).map((row) => ({
    id: Number(row.id),
    previousStage: personStatusSchema.parse(row.previous_stage),
    stage: personStatusSchema.parse(row.stage),
    actorName: String(row.actor_name),
    feedback: String(row.feedback),
    recordedAt: String(row.recorded_at),
    reviewId: typeof row.founder_review_id === "string" ? row.founder_review_id : null,
  }));
}

export function recordHumanReview(path: string, input: Reviewer & {
  personId: string;
  status: HumanReviewStatus;
  expectedReviewId: number | null;
}) {
  return writeRadarDatabase(path, (db) => {
    const personId = canonicalPersonId(db, assertRadarSchema(db), input.personId);
    if (!db.prepare("SELECT 1 FROM people WHERE id = ?").get(personId)) return "missing";

    const latest = latestHumanReview(db, personId);
    if ((latest?.id ?? null) !== input.expectedReviewId || (latest?.status ?? "needs_review") === input.status) {
      return "conflict";
    }

    appendHumanReview(db, personId, input.status, input, new Date().toISOString());
    return "saved";
  });
}

function readHumanReviews(db: DatabaseSync, personId: string): HumanReview[] {
  return db.prepare(`
    SELECT id, status, reviewer_name, recorded_at FROM human_reviews WHERE person_id = ? ORDER BY id DESC
  `).all(personId).map((row) => ({
    id: Number(row.id),
    status: humanReviewStatusSchema.parse(row.status),
    reviewerName: String(row.reviewer_name),
    recordedAt: String(row.recorded_at),
  }));
}

const savedReviewSchema = z.object({
  researchBrief: savedResearchBriefSchema,
  sources: z.array(reviewSourceSchema),
});

export type PersonProfile = PersonRecord & {
  autoTags: Tags | null;
  tagOverrides: Tags;
  createdAt: string;
  updatedAt: string;
  identifiers: { kind: string; value: string; evidenceUrl: string }[];
  signals: { url: string; source: string; title: string; occurredAt: string | null; firstLinkedAt: string }[];
  enrichmentFindings: ExaPersonResearch["findings"];
  reviews: { id: string; reviewedAt: string; approvedAt: string; approvedBy: string; profileJson: string }[];
  researchBrief?: SavedResearchBrief & {
    reviewId: string; savedAt: string; reviewedAt: string; approvedBy: string; sources: ReviewSource[];
  };
};

export function searchRadarPeople(path: string, query: string, limit: number) {
  const { sql, params } = peopleSearchStatement(query, limit);
  return readRadarDatabase(path, (db) => db.prepare(sql).all(...params).map(readPeopleSearchResult)) ?? [];
}

function latestResearchBrief(reviews: PersonProfile["reviews"]): PersonProfile["researchBrief"] {
  for (const review of reviews) {
    const result = savedReviewSchema.safeParse(JSON.parse(review.profileJson));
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
    autoTags: row.auto_tags ? decisionsSchema.parse(JSON.parse(String(row.auto_tags))) : null,
    tagOverrides: decisionsSchema.parse(JSON.parse(String(row.tag_overrides ?? "{}"))),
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

function peopleOrderBy(sort: PeopleSort) {
  switch (sort) {
    case "meet_first":
      return "CASE status WHEN 'must_meet' THEN 0 WHEN 'meet' THEN 1 WHEN 'watch' THEN 2 WHEN 'new' THEN 3 ELSE 4 END, created_at DESC, name COLLATE NOCASE, id";
    case "recent_signal":
      return "latest_signal_at IS NULL, latest_signal_at DESC, created_at DESC, id";
    case "signals":
      return "signal_count DESC, created_at DESC, name COLLATE NOCASE, id";
    case "name":
      return "name COLLATE NOCASE, id";
    default:
      return "created_at DESC, name COLLATE NOCASE, id";
  }
}

export function peopleListQueries(
  status?: PersonStatus, dateRange?: PeopleDateRange, humanReview?: HumanReviewStatus, hasHumanReviews = true, tags?: Tags, hasTags = true,
  sort: PeopleSort = "newest",
) {
  const conditions: string[] = [];
  const bindings: string[] = [];
  const humanReviewStatus = hasHumanReviews ? `COALESCE((
    SELECT human_reviews.status FROM human_reviews WHERE person_id = people.id ORDER BY id DESC LIMIT 1
  ), 'needs_review')` : "'needs_review'";
  if (status) {
    conditions.push("status = ?");
    bindings.push(status);
  }
  if (dateRange) {
    conditions.push("created_at >= ? AND created_at < ?");
    bindings.push(dateRange.from, dateRange.before);
  }
  if (humanReview) {
    conditions.push(`${humanReviewStatus} = ?`);
    bindings.push(humanReview);
  }
  for (const group of groups) {
    const values = tags?.[group];
    if (!values?.length) continue;
    if (!hasTags) {
      conditions.push("0");
      continue;
    }
    conditions.push(`EXISTS (SELECT 1 FROM json_each(json_patch(COALESCE(people.auto_tags, '{}'), people.tag_overrides), ?)
      WHERE value IN (SELECT value FROM json_each(?)))`);
    bindings.push("$." + group, JSON.stringify(group === "domains" ? expandDomains(values) : values));
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const latestSignal = sort === "recent_signal"
    ? `, (
        SELECT MAX(COALESCE(signals.occurred_at, signal_people.first_seen_at))
        FROM signal_people JOIN signals ON signals.url = signal_people.signal_url
        WHERE signal_people.person_id = people.id
      ) AS latest_signal_at`
    : "";
  return {
    bindings,
    where,
    countQuery: `SELECT COUNT(*) AS total FROM people ${where}`,
    pageQuery: `
      SELECT id, name, status, ${humanReviewStatus} AS human_review_status, created_at, (
        SELECT COUNT(DISTINCT signal_url) FROM signal_people WHERE person_id = people.id
      ) AS signal_count${latestSignal}
      FROM people
      ${where}
      ORDER BY ${peopleOrderBy(sort)}
      LIMIT ? OFFSET ?
    `,
  };
}

export function personListItem(row: Row): PersonListItem {
  return {
    id: String(row.id),
    name: String(row.name),
    status: personStatusSchema.parse(row.status),
    humanReviewStatus: humanReviewStatusSchema.parse(row.human_review_status),
    createdAt: String(row.created_at),
    signalCount: Number(row.signal_count),
  };
}

export function readPersonProfile(path: string, personId: string, reviewId?: string) {
  return readRadarDatabase(path, (db, version) => readProfile(db, personId, version, reviewId));
}

export function readPersonProfileForReview(path: string, personId: string, reviewId: string) {
  return readPersonProfile(path, personId, reviewId);
}

export function readPeoplePage(
  path: string, requestedPage: number, pageSize: number, personId?: string, status?: PersonStatus, dateRange?: PeopleDateRange,
  humanReview?: HumanReviewStatus, tags?: Tags, sort: PeopleSort = "newest",
): {
  databaseAvailable: boolean;
  pendingTags: number;
  page: number;
  pageCount: number;
  total: number;
  items: PersonListItem[];
  profile: PersonProfile | null;
  humanReviews: HumanReview[];
  pipelineStageChanges: ReturnType<typeof readPipelineStageChanges>;
} {
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new RangeError("Page and page size must be positive integers.");
  }
  return readRadarDatabase(path, (db, version) => {
    const hasHumanReviews = version >= humanReviewSchemaVersion;
    const { bindings, countQuery, pageQuery } = peopleListQueries(status, dateRange, humanReview, hasHumanReviews, tags, version >= 18, sort);
    const total = Number(db.prepare(countQuery).get(...bindings)?.total);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requestedPage, pageCount);
    const items = db.prepare(pageQuery).all(...bindings, pageSize, (page - 1) * pageSize).map(personListItem);
    const profile = personId ? readProfile(db, personId, version) : null;
    const humanReviews = profile && hasHumanReviews ? readHumanReviews(db, profile.id) : [];
    const pipelineStageChanges = profile && version >= pipelineStageSchemaVersion ? readPipelineStageChanges(db, profile.id) : [];
    const pendingTags = version >= 18
      ? Number(db.prepare("SELECT COUNT(*) AS total FROM people WHERE auto_tags IS NULL").get()?.total)
      : Number(db.prepare("SELECT COUNT(*) AS total FROM people").get()?.total);
    return { databaseAvailable: true, pendingTags, page, pageCount, total, items, profile, humanReviews, pipelineStageChanges };
  }) ?? { databaseAvailable: false, pendingTags: 0, page: 1, pageCount: 1, total: 0, items: [], profile: null, humanReviews: [], pipelineStageChanges: [] };
}
