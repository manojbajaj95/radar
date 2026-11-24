import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { personStatusSchema, type Person } from "@boldcap/domain/person";

import { migrateRadarDatabase, readRadarDatabase } from "./database.ts";
import { identifierOwnerQuery, identifierOwners, profileIdentifiers } from "./person-identifiers.ts";

function matchPerson(db: DatabaseSync, person: Person, evidenceUrl: string) {
  const identifiers = profileIdentifiers(person, evidenceUrl);
  const owners = identifierOwners(identifiers, db.prepare(identifierOwnerQuery));
  if (owners.size === 1) {
    const match = [...owners.values()][0];
    return { kind: "matched" as const, person: { id: match.id, name: match.name, status: personStatusSchema.parse(match.status) } };
  }
  if (owners.size > 1) return { kind: "conflict" as const };
  const sameName = db.prepare("SELECT 1 FROM people WHERE name = ? COLLATE NOCASE LIMIT 1").get(person.name);
  return sameName ? { kind: "name-only" as const } : { kind: "new" as const };
}

export function matchFounderReviewPerson(path: string, person: Person, evidenceUrl: string) {
  return readRadarDatabase(path, (db) => matchPerson(db, person, evidenceUrl)) ?? { kind: "new" as const };
}

export class FounderReviewConflict extends Error {}

export function saveFounderReview(path: string, review: {
  id: string;
  target: { id: string; create: boolean };
  person: Person;
  evidenceUrl: string;
  profileJson: string;
  reviewedAt: string;
  approvedAt: string;
  approvedBy: string;
}) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true, timeout: 5000 });
  try {
    db.exec("BEGIN IMMEDIATE");
    migrateRadarDatabase(db);
    const previous = db.prepare("SELECT person_id FROM founder_reviews WHERE id = ?").get(review.id);
    if (previous) {
      db.exec("COMMIT");
      return { id: String(previous.person_id), reviewId: review.id };
    }

    const match = matchPerson(db, review.person, review.evidenceUrl);
    if (review.target.create ? match.kind !== "new" : match.kind !== "matched" || match.person.id !== review.target.id) {
      throw new FounderReviewConflict("The Person match changed after this proposal was prepared. Start a new review before saving.");
    }
    if (review.target.create) {
      const { name, summary, notes, ...details } = review.person;
      db.prepare(`
        INSERT INTO people (id, name, status, summary, notes, profile_json, created_at, updated_at)
        VALUES (?, ?, 'new', ?, ?, ?, ?, ?)
      `).run(review.target.id, name, summary ?? null, notes ?? null, JSON.stringify(details), review.approvedAt, review.approvedAt);
    }

    // Keep the existing profile fields and add only evidence-backed identifiers.
    const saveIdentifier = db.prepare(`
      INSERT INTO person_identifiers (kind, value, person_id, evidence_url) VALUES (?, ?, ?, ?)
      ON CONFLICT (kind, value) DO NOTHING
    `);
    for (const { kind, value, evidenceUrl } of profileIdentifiers(review.person, review.evidenceUrl)) {
      saveIdentifier.run(kind, value, review.target.id, evidenceUrl);
    }
    db.prepare(`
      INSERT INTO founder_reviews (id, person_id, reviewed_at, approved_at, approved_by, profile_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(review.id, review.target.id, review.reviewedAt, review.approvedAt, review.approvedBy, review.profileJson);
    db.exec("COMMIT");
    return { id: review.target.id, reviewId: review.id };
  } finally {
    db.close();
  }
}
