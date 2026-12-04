import { randomUUID } from "node:crypto";
import type { D1Database, D1PreparedStatement } from "@cloudflare/workers-types";
import type { PersonStatus } from "@boldcap/domain/person";
import { exaPersonResearchSchema, type ExaPersonResearch } from "@boldcap/research/exa";
import { FounderReviewConflict } from "./founder-reviews.ts";
import { personIdentifierUrl, publicPersonIdentifier } from "./person-identifiers.ts";
import { corroboratedProfiles, mergeEnrichedProfile, PersonResearchError } from "./person-research.ts";

type Reference = { id: string; name: string };
type ThreadRow = { person_id: string | null; messages_json: string; revision: number };

const threadQuery = "SELECT person_id, messages_json, revision FROM chat_threads WHERE id = ?";

function decodeThread(row: ThreadRow | null) {
  return row ? {
    personId: row.person_id ?? undefined,
    messages: JSON.parse(row.messages_json) as unknown,
    revision: row.revision,
  } : null;
}

export async function readD1ChatThread(db: D1Database, id: string) {
  return decodeThread(await db.prepare(threadQuery).bind(id).first<ThreadRow>());
}

export async function readD1ChatThreads(db: D1Database, id: string) {
  const [recent, thread] = await Promise.all([
    db.prepare("SELECT id, title FROM chat_threads ORDER BY updated_at DESC, id").all<{ id: string; title: string }>(),
    readD1ChatThread(db, id),
  ]);
  return { recent: recent.results, thread };
}

function messageJson(messages: unknown[]) {
  const json = JSON.stringify(messages);
  if (Buffer.byteLength(json) > 1_900_000) {
    throw new PersonResearchError("This chat has reached its storage limit. Start a new chat.", 413);
  }
  return json;
}

export async function createD1ChatThread(db: D1Database, thread: { id: string; personId?: string; title: string; messages: unknown[] }) {
  const result = await db.prepare(`
    INSERT INTO chat_threads (id, person_id, title, messages_json, revision, updated_at)
    VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT (id) DO NOTHING
  `).bind(thread.id, thread.personId ?? null, thread.title, messageJson(thread.messages), new Date().toISOString()).run();
  return result.meta.changes === 1;
}

export async function updateD1ChatThread(db: D1Database, id: string, revision: number, messages: unknown[]) {
  const result = await db.prepare(`
    UPDATE chat_threads SET messages_json = ?, revision = revision + 1, updated_at = ?
    WHERE id = ? AND revision = ?
  `).bind(messageJson(messages), new Date().toISOString(), id, revision).run();
  return result.meta.changes === 1;
}

export function readD1PersonReference(db: D1Database, id: string) {
  return db.prepare("SELECT id, name FROM people WHERE id = ?").bind(id).first<Reference>();
}

const identifierListQuery = "SELECT kind, value FROM person_identifiers WHERE person_id = ? ORDER BY kind, value";
const signalContextQuery = `
  SELECT s.url, s.title, s.occurred_at AS occurredAt
  FROM signals s WHERE s.url IN (SELECT p.signal_url FROM signal_people p WHERE p.person_id = ?)
  ORDER BY COALESCE(s.occurred_at, s.first_seen_at) DESC, s.url LIMIT 8
`;

export async function readD1PersonResearchContext(db: D1Database, id: string) {
  const [person, identifiers, signals] = await Promise.all([
    readD1PersonReference(db, id),
    db.prepare(identifierListQuery).bind(id).all<{ kind: string; value: string }>(),
    db.prepare(signalContextQuery).bind(id).all<{ url: string; title: string; occurredAt: string | null }>(),
  ]);
  if (!person) throw new PersonResearchError("This Person is no longer in Radar.", 404);
  const profiles = identifiers.results.flatMap(({ kind, value }) => personIdentifierUrl(kind, value) ?? []);
  if (!profiles.length) throw new PersonResearchError("This Person needs a confirmed LinkedIn, GitHub, or ORCID identifier.");
  return { ...person, profiles, signals: signals.results };
}

const enrichmentQuery = `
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
`;

export function d1EnrichmentStatement(db: D1Database, id: string) {
  return db.prepare(enrichmentQuery).bind(id, JSON.stringify(["person", id]));
}

export function d1EnrichmentFromRows(rows: { result_json?: unknown }[]) {
  for (const { result_json } of rows) {
    if (typeof result_json !== "string") continue;
    const data = exaPersonResearchSchema.safeParse(JSON.parse(result_json)).data;
    if (data?.exaIdentityStatus === "matched") return data;
  }
}

const identityOwners = `
  SELECT DISTINCT pi.person_id FROM json_each(?) AS supplied
  JOIN person_identifiers pi ON pi.kind = json_extract(supplied.value, '$.kind')
                            AND pi.value = json_extract(supplied.value, '$.value')
`;

function normalizedProfiles(profiles: string[]) {
  return JSON.stringify(profiles.flatMap((url) => publicPersonIdentifier(url) ?? []));
}

export async function searchD1ResearchPeople(db: D1Database, candidate: { name?: string; profiles: string[] }) {
  const owners = (await db.prepare(`SELECT id, name FROM people WHERE id IN (${identityOwners}) ORDER BY id`)
    .bind(normalizedProfiles(candidate.profiles)).all<Reference>()).results;
  if (owners.length > 1) return { kind: "conflict" as const, people: owners };
  const [person] = owners;
  if (person) {
    const [identifiers, enrichment] = await Promise.all([
      db.prepare(identifierListQuery).bind(person.id).all<{ kind: string; value: string }>(),
      d1EnrichmentStatement(db, person.id).all<{ result_json: string }>(),
    ]);
    const profiles = identifiers.results.flatMap(({ kind, value }) => personIdentifierUrl(kind, value) ?? []);
    return { kind: "matched" as const, person, profiles, enrichment: d1EnrichmentFromRows(enrichment.results) };
  }
  const namesakes = candidate.name ? (await db.prepare("SELECT id, name FROM people WHERE name = ? COLLATE NOCASE ORDER BY id LIMIT 6")
    .bind(candidate.name).all<Reference>()).results : [];
  return namesakes.length ? { kind: "name-only" as const, people: namesakes } : { kind: "new" as const };
}

export async function saveD1ResearchPerson(
  db: D1Database, candidate: { name: string; profiles: string[] }, research: ExaPersonResearch,
) {
  const links = corroboratedProfiles(research);
  if (!links.length) return { kind: "unverified" as const };
  const profiles = links.map(({ url }) => url);
  const allProfiles = [...candidate.profiles, ...profiles];
  const resolved = await searchD1ResearchPeople(db, { name: candidate.name, profiles: allProfiles });
  if (resolved.kind === "conflict" || resolved.kind === "name-only") return resolved;
  const matched = resolved.kind === "matched";
  const now = new Date().toISOString();
  const person = matched ? resolved.person : { id: randomUUID(), name: candidate.name };
  const row = matched ? await db.prepare("SELECT name, summary, profile_json FROM people WHERE id = ?")
    .bind(person.id).first<{ name: string; summary: string | null; profile_json: string }>()
    : { name: person.name, summary: null, profile_json: "{}" };
  if (!row) throw new PersonResearchError("This Person is no longer in Radar.", 404);
  if (matched && !resolved.profiles.some((url) => profiles.includes(url))) return { kind: "unverified" as const };

  // Force a rollback if another request changes ownership or edits the profile after it was read.
  const sameIdentity = matched
    ? db.prepare(`SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM (${identityOwners}) WHERE person_id <> ?)
        AND ? IN (${identityOwners})
        AND EXISTS (SELECT 1 FROM people WHERE id = ? AND name IS ? AND summary IS ? AND profile_json IS ?)
        THEN 1 ELSE json('identity or profile changed') END`)
      .bind(normalizedProfiles(allProfiles), person.id, person.id, normalizedProfiles(profiles),
        person.id, row.name, row.summary, row.profile_json)
    : db.prepare(`SELECT CASE WHEN NOT EXISTS (${identityOwners})
        AND NOT EXISTS (SELECT 1 FROM people WHERE name = ? COLLATE NOCASE)
        THEN 1 ELSE json('identity or profile changed') END`).bind(normalizedProfiles(allProfiles), candidate.name);

  const next = mergeEnrichedProfile(person.id, row, research, links, now);
  const statements: D1PreparedStatement[] = [sameIdentity];
  if (!matched) {
    statements.push(db.prepare(`
      INSERT INTO people (id, name, status, summary, profile_json, created_at, updated_at)
      VALUES (?, ?, 'new', ?, ?, ?, ?)
    `).bind(person.id, person.name, next?.summary ?? null, next?.profileJson ?? "{}", now, now));
  } else if (next) {
    statements.push(db.prepare("UPDATE people SET summary = ?, profile_json = ?, updated_at = MAX(updated_at, ?) WHERE id = ?")
      .bind(next.summary, next.profileJson, now, person.id));
  }
  for (const link of links) {
    const identifier = publicPersonIdentifier(link.url);
    if (!identifier) continue;
    statements.push(db.prepare(`
      INSERT INTO person_identifiers (kind, value, person_id, evidence_url) VALUES (?, ?, ?, ?)
      ON CONFLICT DO NOTHING
    `).bind(identifier.kind, identifier.value, person.id, link.evidenceUrls[0] ?? link.url));
  }
  if (!matched || !resolved.enrichment || (!resolved.enrichment.profileFieldsVersion && research.profileFieldsVersion)) {
    statements.push(db.prepare(`
      INSERT INTO person_exa_enrichments (person_id, status, claim_id, requested_at, finished_at, result_json)
      VALUES (?, 'completed', ?, ?, ?, ?)
      ON CONFLICT (person_id) DO UPDATE SET status = 'completed', claim_id = excluded.claim_id,
        requested_at = excluded.requested_at, finished_at = excluded.finished_at, result_json = excluded.result_json
      WHERE person_exa_enrichments.status <> 'completed'
         OR json_extract(person_exa_enrichments.result_json, '$.exaIdentityStatus') IS NOT 'matched'
         OR coalesce(json_extract(person_exa_enrichments.result_json, '$.profileFieldsVersion'), 0)
          < coalesce(json_extract(excluded.result_json, '$.profileFieldsVersion'), 0)
    `).bind(person.id, randomUUID(), now, now, JSON.stringify(research)));
  }
  await db.batch(statements);
  return { kind: matched ? "matched" as const : "created" as const, person };
}

const reviewQuery = `
  SELECT people.id AS personId, people.name, founder_reviews.profile_json AS profileJson
  FROM founder_reviews JOIN people ON people.id = founder_reviews.person_id WHERE founder_reviews.id = ?
`;

export function readD1FounderReview(db: D1Database, id: string) {
  return db.prepare(reviewQuery).bind(id).first<{ personId: string; name: string; profileJson: string }>();
}

export async function saveD1FounderReview(db: D1Database, review: {
  id: string; personId: string; profileJson: string; reviewedAt: string; approvedAt: string; approvedBy: string;
  researchStatus?: Exclude<PersonStatus, "new">;
}) {
  const statements: D1PreparedStatement[] = [];
  if (review.researchStatus) {
    statements.push(db.prepare(`
      UPDATE people SET status = ?, updated_at = MAX(updated_at, ?)
      WHERE id = ? AND NOT EXISTS (SELECT 1 FROM founder_reviews WHERE id = ?)
    `).bind(review.researchStatus, review.approvedAt, review.personId, review.id));
  }
  statements.push(
    db.prepare(`
      INSERT INTO founder_reviews (id, person_id, reviewed_at, approved_at, approved_by, profile_json)
      SELECT ?, id, ?, ?, ?, ? FROM people WHERE id = ? ON CONFLICT (id) DO NOTHING
    `).bind(review.id, review.reviewedAt, review.approvedAt, review.approvedBy, review.profileJson, review.personId),
    db.prepare(reviewQuery).bind(review.id),
  );
  const [saved] = (await db.batch<{ personId: string; name: string; profileJson: string }>(statements)).at(-1)!.results;
  if (!saved) throw new FounderReviewConflict("The selected Person is no longer available. Start a new review.");
  if (saved.personId !== review.personId) throw new FounderReviewConflict("The review ID belongs to another Person.");
  return saved;
}
