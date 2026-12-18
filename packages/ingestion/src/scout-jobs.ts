import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { readRadarDatabase, writeRadarDatabase } from "./database.ts";
import { scoutTriagePolicyVersion } from "./scout-triage.ts";

const maxAttempts = 3;
const leaseMs = 330_000;
const retryDelayMs = 30_000;

const jobInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("collect_source"), source: z.string(), option: z.string().optional() }),
  z.object({ kind: z.literal("enrich_profile"), url: z.string(), observationKey: z.string(),
    source: z.string().optional(), priority: z.enum(["identified", "standard", "backfill"]).optional(), refresh: z.boolean().optional() }),
]);

type JobInput = z.infer<typeof jobInput>;
export type ClaimedScoutJob = {
  id: string;
  claimId: string;
  attempts: number;
  input: JobInput;
  source: string;
  checkpoint: unknown;
};

export function enqueueScoutJob(db: DatabaseSync, key: unknown[], input: JobInput) {
  const id = randomUUID();
  const jobKey = JSON.stringify(key);
  const now = Date.now();
  db.prepare(`
    INSERT INTO scout_jobs (id, job_key, kind, input_json, available_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(job_key) DO NOTHING
  `).run(id, jobKey, input.kind, JSON.stringify(input), now, now);
  const job = db.prepare("SELECT id, kind, status FROM scout_jobs WHERE job_key = ?").get(jobKey)!;
  return { id: String(job.id), kind: String(job.kind), status: String(job.status) };
}

export function claimScoutJob(path: string, canResearch: boolean, dailyLimit: number, requireTriage = false): ClaimedScoutJob | undefined {
  return writeRadarDatabase(path, (db) => {
    const now = Date.now();
    db.prepare(`
      UPDATE scout_jobs SET status = 'failed', claim_id = NULL, lease_until = NULL,
        error = 'Worker stopped before completing the final attempt.'
      WHERE status = 'running' AND lease_until <= ? AND attempts >= ?
    `).run(now, maxAttempts);
    const day = new Date(now).toISOString().slice(0, 10);
    const used = Number(db.prepare("SELECT requests FROM scout_exa_daily_usage WHERE day = ?").get(day)?.requests ?? 0);
    // Give historical work every fifth paid slot. Unused slots go to the other queue.
    const preferHistory = used % 5 === 4;
    const preferBackfill = preferHistory && used % 10 === 4;
    // Rotate the daily feeds so one large edition cannot consume the entire budget.
    const preferredSource = ["hugging-face-papers", "github-prs", "github-trending", "arxiv"][used % 5];
    const row = db.prepare(`
      SELECT id, input_json, checkpoint_json, attempts FROM scout_jobs
      WHERE attempts < ? AND (
        (status = 'queued' AND available_at <= ?) OR (status = 'running' AND lease_until <= ?)
      ) AND (? OR kind = 'collect_source' OR checkpoint_json IS NOT NULL)
      AND (
        NOT ? OR kind = 'collect_source' OR checkpoint_json IS NOT NULL
        OR EXISTS (
          SELECT 1 FROM scout_follow_up_decisions d
          WHERE d.signal_url = json_extract(input_json, '$.url')
            AND d.observation_key = json_extract(input_json, '$.observationKey')
            AND d.policy_version = ?
        )
      )
      ORDER BY CASE
        WHEN kind = 'collect_source' THEN 0
        WHEN checkpoint_json IS NOT NULL THEN 1
        WHEN json_extract(input_json, '$.priority') = 'backfill' THEN ?
        WHEN created_at < ? THEN ?
        WHEN json_extract(input_json, '$.source') = ? THEN 3
        WHEN json_extract(input_json, '$.priority') = 'identified' THEN 4
        ELSE 5 END, json_extract(input_json, '$.priority') = 'identified' DESC, available_at, created_at, id LIMIT 1
    `).get(maxAttempts, now, now, Number(canResearch && used < dailyLimit),
      Number(requireTriage), scoutTriagePolicyVersion,
      preferBackfill ? 2 : preferHistory ? 3 : 7, Date.parse(day),
      preferBackfill ? 3 : preferHistory ? 2 : 6, preferredSource ?? null);
    if (!row) return;
    const id = String(row.id);
    const input = jobInput.parse(JSON.parse(String(row.input_json)));
    const source = input.kind === "collect_source" ? input.source
      : String(db.prepare("SELECT source FROM signals WHERE url = ?").get(input.url)?.source);
    const claimId = randomUUID();
    db.prepare(`
      UPDATE scout_jobs SET status = 'running', attempts = attempts + 1, claim_id = ?, lease_until = ?, error = NULL WHERE id = ?
    `).run(claimId, now + leaseMs, id);
    return {
      id, claimId, attempts: Number(row.attempts) + 1,
      input, source,
      checkpoint: row.checkpoint_json == null ? undefined : JSON.parse(String(row.checkpoint_json)),
    };
  });
}

export function withScoutJobClaim<T>(path: string, job: ClaimedScoutJob, apply: (db: DatabaseSync) => T) {
  return writeRadarDatabase(path, (db) => {
    const owned = db.prepare("SELECT 1 FROM scout_jobs WHERE id = ? AND claim_id = ? AND lease_until > ?")
      .get(job.id, job.claimId, Date.now());
    if (owned) return apply(db);
  });
}

export function completeScoutJob(db: DatabaseSync, job: ClaimedScoutJob, result: unknown) {
  db.prepare(`
    UPDATE scout_jobs SET status = 'completed', claim_id = NULL, lease_until = NULL, result_json = ? WHERE id = ?
  `).run(JSON.stringify(result), job.id);
}

export function retryScoutJob(path: string, job: ClaimedScoutJob, message: string) {
  return withScoutJobClaim(path, job, (db) => {
    const status = job.attempts < maxAttempts ? "queued" : "failed";
    db.prepare(`
      UPDATE scout_jobs SET status = ?, claim_id = NULL, lease_until = NULL, error = ?, available_at = ? WHERE id = ?
    `).run(status, message, Date.now() + retryDelayMs * 2 ** (job.attempts - 1), job.id);
    return status;
  });
}

export function releaseScoutJob(path: string, job: ClaimedScoutJob, message: string, delayMs = retryDelayMs) {
  return withScoutJobClaim(path, job, (db) => {
    db.prepare(`
      UPDATE scout_jobs SET status = 'queued', attempts = MAX(0, attempts - 1), claim_id = NULL, lease_until = NULL,
        error = ?, available_at = ? WHERE id = ?
    `).run(message, Date.now() + delayMs, job.id);
    return "queued";
  });
}

export function reserveScoutResearch(path: string, job: ClaimedScoutJob, limit: number) {
  return withScoutJobClaim(path, job, (db) => {
    const now = new Date();
    const day = now.toISOString().slice(0, 10);
    const used = db.prepare('SELECT requests FROM scout_exa_daily_usage WHERE day = ?').get(day)?.requests;
    if (Number(used ?? 0) < limit) {
      db.prepare(`
        INSERT INTO scout_exa_daily_usage VALUES (?, 1)
        ON CONFLICT(day) DO UPDATE SET requests = requests + 1
      `).run(day);
      return 'reserved';
    }
    now.setUTCHours(24, 0, 0, 0);
    db.prepare(`
      UPDATE scout_jobs SET status = 'queued', attempts = attempts - 1, claim_id = NULL, lease_until = NULL,
        error = 'Waiting for the daily research budget to reset.', available_at = ? WHERE id = ?
    `).run(now.getTime(), job.id);
    return 'queued';
  });
}

export function listScoutJobs(path: string) {
  return readRadarDatabase(path, (db, version) => version < 9 ? [] : db.prepare(`
    SELECT id, kind, input_json, status, attempts, available_at, error,
      checkpoint_json IS NOT NULL AS has_checkpoint, result_json
    FROM scout_jobs ORDER BY created_at DESC, rowid DESC LIMIT 50
  `).all()) ?? [];
}

export function requeueFailedScoutJob(path: string, id: string) {
  return writeRadarDatabase(path, (db) => db.prepare(`
    UPDATE scout_jobs SET status = 'queued', attempts = 0, available_at = ?, error = NULL
    WHERE id = ? AND status = 'failed'
  `).run(Date.now(), id).changes > 0);
}

export function readScoutCollectionJob(path: string, id: string) {
  return readRadarDatabase(path, (db, version) => {
    if (version < 10) return;
    const row = db.prepare(`SELECT id, status, error, result_json FROM scout_jobs WHERE id = ? AND kind = 'collect_source'`).get(id);
    if (!row) return;
    const counts = { queued: 0, running: 0, completed: 0, failed: 0, conflicts: 0, people: 0 };
    for (const item of db.prepare(`
      SELECT jobs.status, COUNT(*) AS count,
        COUNT(DISTINCT CASE WHEN json_extract(jobs.result_json, '$.outcome') IN ('created','linked')
          THEN json_extract(jobs.result_json, '$.personId') END) AS people,
        SUM(CASE WHEN json_extract(jobs.result_json, '$.outcome') = 'identity_conflict' THEN 1 ELSE 0 END) AS conflicts
      FROM scout_job_children JOIN scout_jobs jobs ON jobs.id = enrichment_id
      WHERE collection_id = ? GROUP BY jobs.status
    `).all(id)) {
      const status = item.status;
      if (status === 'queued' || status === 'running' || status === 'completed' || status === 'failed') {
        counts[status] = Number(item.count);
      }
      counts.conflicts += Number(item.conflicts);
      counts.people += Number(item.people);
    }
    const result: { signals?: number; conflicts?: number; alreadyCollected?: boolean } = row.result_json ? JSON.parse(String(row.result_json)) : {};
    counts.conflicts += result.conflicts ?? 0;
    return { id: String(row.id), status: String(row.status), error: row.error, signals: result.signals, alreadyCollected: result.alreadyCollected, profiles: counts };
  });
}
