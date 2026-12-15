import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { readRadarDatabase, writeRadarDatabase } from "./database.ts";
import { peopleListQueries } from "./people.ts";

type Selection = {
  filters: Parameters<typeof peopleListQueries>;
  ids?: string[];
};

const eligible = `people.status = 'new'
  AND EXISTS (SELECT 1 FROM person_identifiers WHERE person_id = people.id AND kind IN ('github','linkedin','orcid','hugging-face'))
  AND NOT EXISTS (SELECT 1 FROM founder_reviews WHERE person_id = people.id)
  AND NOT EXISTS (SELECT 1 FROM pipeline_stage_changes WHERE person_id = people.id AND actor_kind = 'human')`;

function candidates(db: DatabaseSync, selection: Selection) {
  const { where, bindings } = peopleListQueries(...selection.filters);
  const ids = selection.ids ?? [];
  const restrict = selection.ids ? `AND people.id IN (${ids.map(() => "?").join(",")})` : "";
  return db.prepare(`SELECT people.id FROM people ${where} ${where ? "AND" : "WHERE"} ${eligible}
    ${restrict} AND NOT EXISTS (SELECT 1 FROM review_jobs WHERE person_id = people.id AND state IN ('queued','running'))
    ORDER BY name COLLATE NOCASE, id`).all(...bindings, ...ids).map(row => String(row.id));
}

function digest(ids: string[]) {
  return createHash("sha256").update(JSON.stringify(ids)).digest("hex");
}

export function previewReviews(path: string, selection: Selection) {
  return writeRadarDatabase(path, db => {
    const ids = candidates(db, selection);
    return { count: ids.length, digest: digest(ids) };
  });
}

export function queueReviews(path: string, selection: Selection, expected: string, limit: number, user: string) {
  return writeRadarDatabase(path, db => {
    const ids = candidates(db, selection);
    if (digest(ids) !== expected || limit > ids.length) return false;
    const batch = db.prepare("INSERT INTO review_batches(requested_by, created_at) VALUES (?, ?)").run(user, new Date().toISOString());
    const insert = db.prepare("INSERT INTO review_jobs(review_id, batch_id, person_id, state) VALUES (?, ?, ?, 'queued')");
    for (const id of ids.slice(0, limit)) insert.run(randomUUID(), batch.lastInsertRowid, id);
    return true;
  });
}

export function controlReviews(path: string, id: number, action: "pause" | "resume" | "retry") {
  return writeRadarDatabase(path, db => {
    if (action !== "retry") {
      db.prepare("UPDATE review_batches SET paused = ? WHERE id = ?").run(Number(action === "pause"), id);
      return;
    }
    db.prepare(`UPDATE review_jobs SET state = CASE WHEN EXISTS (
      SELECT 1 FROM people WHERE people.id = review_jobs.person_id AND ${eligible}
      AND NOT EXISTS (SELECT 1 FROM review_jobs active WHERE active.person_id = people.id AND active.state IN ('running','queued'))
    ) THEN 'queued' ELSE 'skipped' END WHERE batch_id = ? AND state = 'failed'`).run(id);
  });
}

export function reviewProgress(path: string) {
  return readRadarDatabase(path, (db, version) => {
    if (version < 17) return;
    const starts = Number(db.prepare("SELECT starts FROM review_daily_usage WHERE day = date('now')").get()?.starts ?? 0);
    const batches = db.prepare(`SELECT batch_id, paused, count(*) total, sum(state='queued') queued,
      sum(state='running') running, sum(state='failed') failed, sum(state='saved') saved, sum(state='skipped') skipped
      FROM review_jobs JOIN review_batches ON batch_id = review_batches.id GROUP BY batch_id
      HAVING queued + running + failed > 0 OR batch_id = (SELECT max(id) FROM review_batches)
      ORDER BY batch_id DESC`).all().map(row => ({
      id: Number(row.batch_id), paused: Boolean(row.paused), total: Number(row.total), queued: Number(row.queued),
      running: Number(row.running), saved: Number(row.saved), failed: Number(row.failed), skipped: Number(row.skipped),
    }));
    return { starts, batches };
  }) ?? { starts: 0, batches: [] };
}

function stillEligible(db: DatabaseSync, id: string) {
  return !!db.prepare(`SELECT 1 FROM people WHERE id = ? AND ${eligible}`).get(id);
}

export function claimReview(path: string, daily: number, concurrency: number) {
  const pending = readRadarDatabase(path, (db, version) => version >= 17 && db.prepare(`
    SELECT 1 FROM review_jobs JOIN review_batches ON batch_id = review_batches.id
    WHERE (state = 'queued' AND paused = 0) OR (state = 'running' AND lease_until <= ?) LIMIT 1`).get(Date.now()));
  if (!pending) return;
  return writeRadarDatabase(path, db => {
    const now = Date.now();
    db.prepare("UPDATE review_jobs SET state='queued', lease_until=NULL WHERE state='running' AND lease_until <= ?").run(now);
    if (Number(db.prepare("SELECT count(*) n FROM review_jobs WHERE state='running'").get()?.n) >= concurrency ||
        Number(db.prepare("SELECT starts FROM review_daily_usage WHERE day = date('now')").get()?.starts ?? 0) >= daily) return;
    const next = db.prepare(`SELECT review_id, person_id FROM review_jobs JOIN review_batches ON batch_id = review_batches.id
      WHERE state='queued' AND paused=0 ORDER BY batch_id, review_jobs.rowid LIMIT 1`);
    for (let row = next.get(); row; row = next.get()) {
      const reviewId = String(row.review_id);
      const personId = String(row.person_id);
      if (!stillEligible(db, personId)) {
        db.prepare("UPDATE review_jobs SET state='skipped' WHERE review_id=?").run(reviewId);
        continue;
      }
      const lease = now + 240_000;
      db.prepare("UPDATE review_jobs SET state='running', lease_until=? WHERE review_id=?").run(lease, reviewId);
      db.exec("INSERT INTO review_daily_usage VALUES (date('now'), 1) ON CONFLICT(day) DO UPDATE SET starts=starts+1");
      return { personId, reviewId, lease };
    }
  });
}

// Called inside the founder review transaction. A stale worker cannot write after a reclaim.
export function completeReview(db: DatabaseSync, reviewId: string, personId: string, lease: number) {
  if (!stillEligible(db, personId)) return false;
  return db.prepare(`UPDATE review_jobs SET state='saved', lease_until=NULL
    WHERE review_id=? AND person_id=? AND state='running' AND lease_until=? AND lease_until>?`)
    .run(reviewId, personId, lease, Date.now()).changes === 1;
}

export function finishUnresolvedReview(path: string, job: { reviewId: string; personId: string; lease: number }) {
  writeRadarDatabase(path, db => {
    db.prepare("UPDATE review_jobs SET state=?, lease_until=NULL WHERE review_id=? AND state='running' AND lease_until=?")
      .run(stillEligible(db, job.personId) ? "failed" : "skipped", job.reviewId, job.lease);
  });
}
