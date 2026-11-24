import { readFileSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migrations = [
  new URL("./migrations/001-scout.sql", import.meta.url),
  new URL("./migrations/002-founder-reviews.sql", import.meta.url),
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
