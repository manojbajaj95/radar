import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import { personRecordSchema, personSchema, type Person, type PersonLink } from "@boldcap/domain/person";
import type { SignalWithPeople } from "@boldcap/domain/signal";

const schemaVersion = 1;
const migration = new URL("./migrations/001-scout.sql", import.meta.url);
const identifierOwnerQuery = `
  SELECT people.id, people.name, people.status
  FROM person_identifiers JOIN people ON people.id = person_identifiers.person_id
  WHERE person_identifiers.kind = ? AND person_identifiers.value = ?
`;
const githubReservedPaths = new Set([
  "about", "apps", "collections", "events", "explore", "features", "issues", "login",
  "marketplace", "notifications", "orgs", "pulls", "search", "settings", "signup", "sponsors", "topics", "trending",
]);

type Identifier = { kind: "github" | "linkedin" | "orcid"; value: string; evidenceUrl: string };

type Match = { id: string; name: string; status: string; identifiers: Identifier[] };

function profileIdentifier(link: PersonLink, signalUrl: string): Identifier | undefined {
  const url = new URL(link.url);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.replace(/\/+$/, "");
  if (url.username || url.password || url.port) return undefined;
  const evidenceUrl = link.evidenceUrls[0] ?? signalUrl;

  if (link.kind === "github" && host === "github.com" && /^\/[a-z\d](?:[a-z\d-]{0,38})$/i.test(path)) {
    const value = path.slice(1).toLowerCase();
    if (!githubReservedPaths.has(value)) return { kind: "github", value, evidenceUrl };
  }
  if (link.kind === "linkedin" && host === "linkedin.com") {
    const value = path.match(/^\/in\/([a-z\d_-]+)$/i)?.[1]?.toLowerCase();
    if (value) return { kind: "linkedin", value, evidenceUrl };
  }
  if (link.kind === "orcid" && host === "orcid.org") {
    const value = path.match(/^\/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])$/i)?.[1]?.toUpperCase();
    if (value) return { kind: "orcid", value, evidenceUrl };
  }
  return undefined;
}

function profileIdentifiers(person: Person, signalUrl: string) {
  const identifiers = new Map<string, Identifier>();
  for (const link of person.links ?? []) {
    const identifier = profileIdentifier(link, signalUrl);
    if (identifier) identifiers.set(`${identifier.kind}:${identifier.value}`, identifier);
  }
  return [...identifiers.values()];
}

function identifierOwners(identifiers: Identifier[], statement: StatementSync) {
  const matches = new Map<string, Match>();
  for (const identifier of identifiers) {
    const owner = statement.get(identifier.kind, identifier.value);
    if (typeof owner?.id === "string" && typeof owner.name === "string" && typeof owner.status === "string") {
      const match = matches.get(owner.id);
      if (match) match.identifiers.push(identifier);
      else matches.set(owner.id, { id: owner.id, name: owner.name, status: owner.status, identifiers: [identifier] });
    }
  }
  return matches;
}

function prepareIngestion(db: DatabaseSync) {
  return {
    saveSignal: db.prepare(`
      INSERT INTO signals (url, source, title, occurred_at, first_seen_at, last_seen_at, extra_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (url) DO UPDATE SET
        source = CASE WHEN excluded.last_seen_at >= last_seen_at THEN excluded.source ELSE source END,
        title = CASE WHEN excluded.last_seen_at >= last_seen_at THEN excluded.title ELSE title END,
        occurred_at = CASE WHEN excluded.last_seen_at >= last_seen_at THEN excluded.occurred_at ELSE occurred_at END,
        first_seen_at = min(first_seen_at, excluded.first_seen_at),
        last_seen_at = max(last_seen_at, excluded.last_seen_at),
        extra_json = CASE WHEN excluded.last_seen_at >= last_seen_at THEN excluded.extra_json ELSE extra_json END
    `),
    findObservation: db.prepare("SELECT person_id FROM signal_people WHERE signal_url = ? AND observation_key = ?"),
    findIdentifier: db.prepare(identifierOwnerQuery),
    savePerson: db.prepare(`
      INSERT INTO people (id, name, status, summary, notes, profile_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `),
    saveIdentifier: db.prepare(`
      INSERT INTO person_identifiers (kind, value, person_id, evidence_url) VALUES (?, ?, ?, ?)
      ON CONFLICT (kind, value) DO NOTHING
    `),
    saveObservation: db.prepare(`
      INSERT INTO signal_people (
        signal_url, observation_key, observed_profile_json, person_id, resolution_status, first_seen_at, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (signal_url, observation_key) DO UPDATE SET
        person_id = excluded.person_id,
        resolution_status = excluded.resolution_status,
        first_seen_at = min(first_seen_at, excluded.first_seen_at),
        last_seen_at = max(last_seen_at, excluded.last_seen_at)
    `),
  };
}

export function ingestScoutResults(path: string, results: SignalWithPeople[]) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true, timeout: 5000 });
  let transactionOpen = false;

  try {
    db.exec("BEGIN IMMEDIATE");
    transactionOpen = true;
    const version = db.prepare("PRAGMA user_version").get()?.user_version;
    if (version === 0) {
      db.exec(readFileSync(migration, "utf8"));
      db.exec("PRAGMA user_version = 1");
    } else if (version !== schemaVersion) {
      throw new Error("This file uses an unsupported Radar schema version.");
    }

    const statements = prepareIngestion(db);
    const report = { signals: results.length, observations: 0, peopleCreated: 0, linked: 0, unresolved: 0, conflicts: 0 };
    for (const { signal, people } of results) {
      const seenAt = new Date(signal.observedAt).toISOString();
      statements.saveSignal.run(signal.url, signal.source, signal.title, signal.occurredAt ?? null, seenAt, seenAt, JSON.stringify(signal.extra));

      const profileCounts = new Map<string, number>();
      for (const person of people) {
        const profileJson = JSON.stringify(person);
        const occurrence = (profileCounts.get(profileJson) ?? 0) + 1;
        profileCounts.set(profileJson, occurrence);
        const observationKey = createHash("sha256").update(JSON.stringify([profileJson, occurrence])).digest("hex");

        const existingPersonId = statements.findObservation.get(signal.url, observationKey)?.person_id;
        let personId = typeof existingPersonId === "string" ? existingPersonId : null;
        let resolutionStatus = "linked";
        if (!personId) {
          const identifiers = profileIdentifiers(person, signal.url);
          const matches = identifierOwners(identifiers, statements.findIdentifier);
          if (!identifiers.length) {
            resolutionStatus = "unresolved";
          } else if (matches.size > 1) {
            resolutionStatus = "conflict";
          } else {
            personId = matches.keys().next().value ?? null;
            if (!personId) {
              const { id, name, status, summary, notes, ...details } = personRecordSchema.parse({ ...person, id: randomUUID() });
              statements.savePerson.run(id, name, status, summary ?? null, notes ?? null, JSON.stringify(details), seenAt, seenAt);
              personId = id;
              report.peopleCreated++;
            }
            for (const { kind, value, evidenceUrl } of identifiers) {
              statements.saveIdentifier.run(kind, value, personId, evidenceUrl);
            }
          }
        }
        statements.saveObservation.run(signal.url, observationKey, profileJson, personId, resolutionStatus, seenAt, seenAt);
        report.observations++;
        if (resolutionStatus === "linked") report.linked++;
        else if (resolutionStatus === "unresolved") report.unresolved++;
        else report.conflicts++;
      }
    }
    db.exec("COMMIT");
    transactionOpen = false;
    return report;
  } finally {
    try {
      if (transactionOpen) db.exec("ROLLBACK");
    } finally {
      db.close();
    }
  }
}

export function scoutReviewQueue(path: string, limit: number, signalUrl?: string) {
  if (!existsSync(path)) throw new Error(`No Radar database at ${path}. Run ingest first.`);
  const db = new DatabaseSync(path, { readOnly: true, timeout: 5000 });
  try {
    db.exec("BEGIN");
    if (db.prepare("PRAGMA user_version").get()?.user_version !== schemaVersion) {
      throw new Error("This file does not use the current Radar schema.");
    }
    const findIdentifier = db.prepare(identifierOwnerQuery);
    const rows = db.prepare(`
      SELECT signal_people.signal_url, signal_people.observation_key, signal_people.observed_profile_json,
        signal_people.resolution_status, signals.title
      FROM signal_people JOIN signals ON signals.url = signal_people.signal_url
      WHERE signal_people.person_id IS NULL AND (? IS NULL OR signal_people.signal_url = ?)
      ORDER BY (signal_people.resolution_status = 'conflict') DESC, signal_people.first_seen_at, signal_people.signal_url, signal_people.observation_key
      LIMIT ?
    `).all(signalUrl ?? null, signalUrl ?? null, limit);
    const items = rows.map((row) => {
      const url = String(row.signal_url);
      const person = personSchema.parse(JSON.parse(String(row.observed_profile_json)));
      const identifiers = profileIdentifiers(person, url);
      return {
        signalUrl: url,
        signalTitle: row.title,
        observationKey: row.observation_key,
        person,
        reason: row.resolution_status === "conflict" ? "conflicting-identifiers" : "missing-identifier",
        identifiers,
        candidates: [...identifierOwners(identifiers, findIdentifier).values()],
      };
    });
    db.exec("COMMIT");
    return items;
  } finally {
    db.close();
  }
}
