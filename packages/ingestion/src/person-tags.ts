import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { personRecordSchema } from "@boldcap/domain/person";
import { decisionsSchema, type Tags } from "@boldcap/domain/tags";
import { assertRadarSchema, readRadarDatabase, writeRadarDatabase } from "./database.ts";
import { classify } from "./decider.ts";
import { readPersonEnrichment } from "./person-research.ts";

export function correctTags(path: string, id: string, expected: Tags, overrides: Tags) {
  return writeRadarDatabase(path, (db) => {
    const row = db.prepare("SELECT tag_overrides FROM people WHERE id = ?").get(id);
    if (!row || !isDeepStrictEqual(JSON.parse(String(row.tag_overrides)), expected)) return false;
    db.prepare("UPDATE people SET tag_overrides = ? WHERE id = ?").run(
      JSON.stringify(decisionsSchema.parse(overrides)),
      id,
    );
    return true;
  });
}

// Only include professional profile fields, cited enrichment and linked work. Never send notes or reviews.
function context(db: DatabaseSync, id: string) {
  const row = db.prepare("SELECT name, summary, profile_json FROM people WHERE id = ? AND auto_tags IS NULL").get(id);
  if (!row) return;
  const profile = personRecordSchema.parse({ ...JSON.parse(String(row.profile_json)), id, name: row.name });
  const findings = readPersonEnrichment(db, assertRadarSchema(db), id)
    ?.findings.filter(
      (f) =>
        f.citations.length &&
        f.confidence !== "low" &&
        [
          "summary",
          "jobTitle",
          "employer",
          "educationInstitution",
          "founderOrganization",
          "sourceAffiliation",
        ].includes(f.field),
    )
    .map(({ field, value }) => ({ field, value }));
  const work = db
    .prepare(
      `SELECT DISTINCT title FROM signals JOIN signal_people ON url = signal_url
       WHERE person_id = ? ORDER BY signals.first_seen_at DESC, title LIMIT 12`,
    )
    .all(id)
    .map((s) => s.title);
  const serialize = (value: unknown) =>
    JSON.stringify(value, (_, item) => {
      if (Array.isArray(item)) return item.length ? item.slice(0, 12) : undefined;
      if (typeof item === "string") return item.slice(0, 1000);
      return item ?? undefined;
    });
  const evidence = {
    summary: row.summary,
    findings,
    education: profile.education.map(({ institution, degree, status, endYear }) => ({
      institution,
      degree,
      status,
      endYear,
    })),
    employment: profile.companyAffiliations.map(({ organizationName, title, status, startYear, endYear }) => ({
      organizationName,
      title,
      status,
      startYear,
      endYear,
    })),
    authoredWorkAndContributions: work,
  };
  return serialize(evidence) === "{}" ? "{}" : serialize({ name: row.name, ...evidence });
}

export async function tagNextPerson(path: string, key: string, skip: string[] = []) {
  let selected: string | undefined;
  try {
    const job = readRadarDatabase(path, (db) => {
      const row = db
        .prepare(
          `SELECT id FROM people WHERE auto_tags IS NULL
      AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY created_at DESC, id LIMIT 1`,
        )
        .get(JSON.stringify(skip));
      if (row) {
        selected = String(row.id);
        return { id: selected, state: context(db, selected) };
      }
    });
    if (!job?.state) return false;
    // Profiles without evidence need no provider request.
    const tags = job.state === "{}" ? {} : (await classify(job.state, key)).tags;
    // Evidence can change while the provider request is in flight.
    writeRadarDatabase(path, (db) => {
      if (context(db, job.id) === job.state) {
        db.prepare("UPDATE people SET auto_tags = ? WHERE id = ?").run(JSON.stringify(tags), job.id);
      }
    });
    return true;
  } catch (error) {
    if (selected) skip.push(selected);
    throw error;
  }
}

export function startTagWorker(path: string, key: string, stopped: () => boolean) {
  const failures: string[] = [];
  let initialized = false;
  async function poll() {
    if (stopped()) return;
    // The free endpoint limits both tokens and requests. Keep classification serial.
    let wait = 7500;
    try {
      if (!initialized) {
        writeRadarDatabase(path, () => {});
        initialized = true;
      }
      if (!(await tagNextPerson(path, key, failures))) {
        failures.length = 0;
        wait = 30000;
      }
    } catch (error) {
      if (failures.length >= 25) failures.length = 0;
      const reason =
        error instanceof Error && /^Decider HTTP \d+$/.test(error.message) ? error.message : "Tagging failed";
      console.error(reason + ". Retrying pending profiles later.");
      wait = reason.endsWith("429") ? 300000 : 60000;
    }
    setTimeout(() => void poll(), wait).unref();
  }
  void poll();
}
