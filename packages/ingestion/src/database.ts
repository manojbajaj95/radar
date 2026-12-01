import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

const migrations = [
  new URL("./migrations/001-scout.sql", import.meta.url),
  new URL("./migrations/002-founder-reviews.sql", import.meta.url),
  new URL("./migrations/003-scout-enrichment.sql", import.meta.url),
  new URL("./migrations/004-scout-runs.sql", import.meta.url),
  new URL("./migrations/005-follow-up.sql", import.meta.url),
  new URL("./migrations/006-person-enrichment.sql", import.meta.url),
  new URL("./migrations/007-chat-threads.sql", import.meta.url),
];

function schemaVersion(db: DatabaseSync) {
  return Number(db.prepare("PRAGMA user_version").get()?.user_version);
}

export function assertRadarSchema(db: DatabaseSync) {
  const version = schemaVersion(db);
  if (!Number.isInteger(version) || version < 1 || version > migrations.length) {
    throw new Error("This file does not use a supported Radar schema.");
  }
  return version;
}

export function migrateRadarDatabase(db: DatabaseSync) {
  const version = schemaVersion(db);
  if (version !== 0) assertRadarSchema(db);
  for (const [index, migration] of migrations.entries()) {
    if (index < version) continue;
    db.exec(readFileSync(migration, "utf8"));
    db.exec(`PRAGMA user_version = ${index + 1}`);
  }
}

export function readRadarDatabase<T>(path: string, read: (db: DatabaseSync, version: number) => T): T | null {
  if (!statSync(path, { throwIfNoEntry: false })) return null;

  const db = new DatabaseSync(path, { readOnly: true, timeout: 5000 });
  try {
    db.exec("BEGIN");
    const result = read(db, assertRadarSchema(db));
    db.exec("COMMIT");
    return result;
  } finally {
    db.close();
  }
}

export function writeRadarDatabase<T>(path: string, write: (db: DatabaseSync) => T): T {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true, timeout: 5000 });
  try {
    db.exec("BEGIN IMMEDIATE");
    try {
      migrateRadarDatabase(db);
      const result = write(db);
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
  }
}
