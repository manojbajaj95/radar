import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { scoutPaused } from "@boldcap/scout/source-catalog";
import { personSchema } from "@boldcap/domain/person";
import type { SignalWithPeople } from "@boldcap/domain/signal";

import { assertRadarSchema, writeRadarDatabase } from "./database.ts";
import { identifierOwnerQuery, identifierOwners, profileIdentifiers } from "./person-identifiers.ts";
import { enqueueScoutJob } from "./scout-jobs.ts";
import { observationColumns, observationUpsert, scoutObservations, scoutSignalValues, signalColumns, signalUpsert } from "./scout-records.ts";

function prepareIngestion(db: DatabaseSync) {
  return {
    saveSignal: db.prepare(`
      INSERT INTO signals (${signalColumns}) VALUES (?, ?, ?, ?, ?, ?, ?) ${signalUpsert}
    `),
    findObservation: db.prepare("SELECT person_id, resolution_status FROM signal_people WHERE signal_url = ? AND observation_key = ?"),
    saveObservation: db.prepare(`
      INSERT INTO signal_people (${observationColumns}) VALUES (?, ?, ?, ?, ?, ?, ?) ${observationUpsert}
    `),
  };
}

export function queueProfile(db: DatabaseSync, url: string, observationKey: string, personId: string | null, priority: "identified" | "standard" | "backfill" = "standard", source?: string) {
  const key = personId ? ["enrich", "person", personId] : ["enrich", "observation", url, observationKey];
  return enqueueScoutJob(db, key, {
    kind: "enrich_profile", url, observationKey, priority, source,
  });
}

export function ingestScoutResults(path: string, results: SignalWithPeople[]) {
  return writeRadarDatabase(path, (db) => saveScoutResults(db, results));
}

export function saveScoutResults(db: DatabaseSync, results: SignalWithPeople[], options?: {
  onQueued: (childId: string) => void;
}) {
  const statements = prepareIngestion(db);
  const report = { signals: 0, observations: 0, peopleCreated: 0, linked: 0, unresolved: 0, conflicts: 0 };
  for (const { signal, people } of results) {
    if (scoutPaused(signal.source) || !people.length) continue;
    report.signals++;
    const seenAt = new Date(signal.observedAt).toISOString();
    statements.saveSignal.run(...scoutSignalValues(signal));

    for (const { person, profileJson, key: observationKey } of scoutObservations(people)) {
      const prior = statements.findObservation.get(signal.url, observationKey);
      const personId = prior?.person_id ?? null;
      const resolutionStatus = prior?.resolution_status ?? "unresolved";
      statements.saveObservation.run(signal.url, observationKey, profileJson, personId, resolutionStatus, seenAt, seenAt);
      const identified = personId || profileIdentifiers(person, signal.url).length;
      const child = queueProfile(db, signal.url, observationKey, null, identified ? "identified" : "standard", signal.source);
      options?.onQueued(child.id);
      report.observations++;
      if (resolutionStatus === "linked") report.linked++;
      else if (resolutionStatus === "unresolved") report.unresolved++;
      else report.conflicts++;
    }
  }
  return report;
}

export function scoutReviewQueue(path: string, limit: number, signalUrl?: string) {
  if (!existsSync(path)) throw new Error(`No Radar database at ${path}. Run ingest first.`);
  const db = new DatabaseSync(path, { readOnly: true, timeout: 5000 });
  try {
    db.exec("BEGIN");
    assertRadarSchema(db);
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
