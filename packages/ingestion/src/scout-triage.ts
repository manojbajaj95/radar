import type { DatabaseSync } from "node:sqlite";
import { personSchema, type Person } from "@boldcap/domain/person";
import { pausedScoutSources } from "@boldcap/scout/source-catalog";
import { z } from "zod";
import { assertRadarSchema, readRadarDatabase, writeRadarDatabase } from "./database.ts";

export const scoutTriagePolicyVersion = "indian-origin-name-triage-v1";
export const defaultScoutTriageModel = "perplexity/pplx-decider-v1.3:free";
export const scoutTriageThreshold = 0.4;
export const scoutTriageBatchSize = 40;

export type ScoutTriageCandidate = {
  jobId?: string;
  signalUrl: string;
  observationKey: string;
  source: string;
  name: string;
  label: string;
};

export type ScoutTriageDecision = ScoutTriageCandidate & {
  worthFollowUp: boolean;
  score: number;
  reason: string;
};

export type ScoutTriageClassifier = (
  candidates: readonly ScoutTriageCandidate[],
) => Promise<ScoutTriageDecision[]>;

const responseSchema = z.object({
  answers: z.record(z.string(), z.object({ noul: z.number().min(0).max(1) })),
});

function clean(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function triageLabel(person: Person) {
  const name = clean(person.name, 80);
  const clues: string[] = [];
  if (person.location) clues.push(clean(person.location, 60));
  const affiliations = [...new Set(
    (person.companyAffiliations ?? [])
      .map(({ organizationName }) => organizationName?.trim())
      .filter((value): value is string => Boolean(value)),
  )].slice(0, 2);
  for (const affiliation of affiliations) clues.push(clean(affiliation, 60));
  return clues.length ? clean(`${name} (${clues.join("; ")})`, 160) : name;
}

export async function classifyIndianOriginBatch(
  candidates: readonly ScoutTriageCandidate[],
  apiKey: string,
  model = defaultScoutTriageModel,
): Promise<ScoutTriageDecision[]> {
  if (!candidates.length) return [];
  const uniqueLabels: string[] = [];
  const labelIndex = new Map<string, number>();
  for (const candidate of candidates) {
    if (!labelIndex.has(candidate.label)) {
      labelIndex.set(candidate.label, uniqueLabels.length);
      uniqueLabels.push(candidate.label);
    }
  }

  const state = uniqueLabels.map((label, index) => `P${index}: ${label}`).join("\n");
  const questions = Object.fromEntries(uniqueLabels.map((label, index) => [
    `p${index}`,
    {
      type: "noul",
      instructions:
        `Is entry P${index} (${label}) likely a person of Indian origin or Indian diaspora, ` +
        `based on their name or any listed Indian institution/location? ` +
        `Answer yes regardless of whether they currently work outside India.`,
    },
  ]));

  const response = await fetch("https://openrouter.ai/api/v1/decisions", {
    method: "POST",
    headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ model, state, questions }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    const error = new Error("Decider HTTP " + response.status);
    Object.assign(error, { status: response.status });
    throw error;
  }

  const parsed = responseSchema.parse(await response.json());
  return candidates.map((candidate) => {
    const index = labelIndex.get(candidate.label)!;
    const answer = parsed.answers[`p${index}`];
    if (!answer) throw new Error("Decider omitted a triage answer.");
    const score = answer.noul;
    const worthFollowUp = score >= scoutTriageThreshold;
    const reason = worthFollowUp
      ? `Likely Indian origin (Decider score ${score.toFixed(2)})`
      : `Unlikely Indian origin (Decider score ${score.toFixed(2)})`;
    return { ...candidate, worthFollowUp, score, reason };
  });
}

export function readScoutTriageDecision(db: DatabaseSync, signalUrl: string, observationKey: string) {
  const row = db.prepare(`
    SELECT worth_follow_up, reason FROM scout_follow_up_decisions
    WHERE signal_url = ? AND observation_key = ? AND policy_version = ?
  `).get(signalUrl, observationKey, scoutTriagePolicyVersion);
  if (!row) return undefined;
  return { worthFollowUp: row.worth_follow_up === 1, reason: String(row.reason) };
}

export function saveScoutTriageDecisions(db: DatabaseSync, decisions: readonly ScoutTriageDecision[], decidedAt = new Date().toISOString()) {
  const save = db.prepare(`
    INSERT INTO scout_follow_up_decisions
      (signal_url, observation_key, policy_version, worth_follow_up, reason, decided_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(signal_url, observation_key, policy_version) DO NOTHING
  `);
  for (const decision of decisions) {
    save.run(
      decision.signalUrl,
      decision.observationKey,
      scoutTriagePolicyVersion,
      decision.worthFollowUp ? 1 : 0,
      decision.reason,
      decidedAt,
    );
  }
}

function candidateFromRow(row: Record<string, unknown>): ScoutTriageCandidate {
  const person = personSchema.parse(JSON.parse(String(row.observed_profile_json)));
  return {
    jobId: typeof row.job_id === "string" ? row.job_id : undefined,
    signalUrl: String(row.signal_url),
    observationKey: String(row.observation_key),
    source: String(row.source),
    name: person.name,
    label: triageLabel(person),
  };
}

function readQueuedUntriagedJobs(db: DatabaseSync, limit: number): ScoutTriageCandidate[] {
  const paused = pausedScoutSources.map(() => "?").join(",");
  return db.prepare(`
    SELECT j.id AS job_id, p.signal_url, p.observation_key, s.source, p.observed_profile_json
    FROM scout_jobs j
    JOIN signal_people p
      ON p.signal_url = json_extract(j.input_json, '$.url')
     AND p.observation_key = json_extract(j.input_json, '$.observationKey')
    JOIN signals s ON s.url = p.signal_url
    WHERE j.kind = 'enrich_profile' AND j.status = 'queued' AND j.checkpoint_json IS NULL
      AND s.source NOT IN (${paused})
      AND NOT EXISTS (
        SELECT 1 FROM scout_follow_up_decisions d
        WHERE d.signal_url = p.signal_url AND d.observation_key = p.observation_key
          AND d.policy_version = ?
      )
    ORDER BY
      CASE WHEN json_extract(j.input_json, '$.priority') = 'backfill' THEN 1 ELSE 0 END,
      j.created_at DESC, j.id
    LIMIT ?
  `).all(...pausedScoutSources, scoutTriagePolicyVersion, limit).map(candidateFromRow);
}

function readUnresolvedUntriagedObservations(db: DatabaseSync, limit: number): ScoutTriageCandidate[] {
  const paused = pausedScoutSources.map(() => "?").join(",");
  return db.prepare(`
    SELECT NULL AS job_id, p.signal_url, p.observation_key, s.source, p.observed_profile_json
    FROM signal_people p
    JOIN signals s ON s.url = p.signal_url
    WHERE p.person_id IS NULL AND p.resolution_status <> 'conflict'
      AND s.source NOT IN (${paused})
      AND NOT EXISTS (
        SELECT 1 FROM scout_follow_up_decisions d
        WHERE d.signal_url = p.signal_url AND d.observation_key = p.observation_key
          AND d.policy_version = ?
      )
    ORDER BY p.first_seen_at DESC, p.signal_url, p.observation_key
    LIMIT ?
  `).all(...pausedScoutSources, scoutTriagePolicyVersion, limit).map(candidateFromRow);
}

function applyBatchDecisions(
  db: DatabaseSync,
  version: number,
  decisions: readonly ScoutTriageDecision[],
  canLinkWithoutResearch?: (db: DatabaseSync, version: number, url: string, observationKey: string) => boolean,
) {
  saveScoutTriageDecisions(db, decisions);
  const skipJob = db.prepare(`
    UPDATE scout_jobs SET status = 'completed', claim_id = NULL, lease_until = NULL, result_json = ?
    WHERE id = ? AND status = 'queued' AND checkpoint_json IS NULL
  `);
  const skipByObservation = db.prepare(`
    UPDATE scout_jobs SET status = 'completed', claim_id = NULL, lease_until = NULL, result_json = ?
    WHERE kind = 'enrich_profile' AND status = 'queued' AND checkpoint_json IS NULL
      AND json_extract(input_json, '$.url') = ? AND json_extract(input_json, '$.observationKey') = ?
  `);
  let skippedJobs = 0;
  for (const decision of decisions) {
    if (decision.worthFollowUp) continue;
    if (canLinkWithoutResearch?.(db, version, decision.signalUrl, decision.observationKey)) continue;
    const payload = JSON.stringify({ outcome: "skipped_triage", reason: decision.reason });
    const result = decision.jobId
      ? skipJob.run(payload, decision.jobId)
      : skipByObservation.run(payload, decision.signalUrl, decision.observationKey);
    skippedJobs += Number(result.changes);
  }
  return skippedJobs;
}

export async function triageQueuedScoutJobs(
  path: string,
  options: {
    classify: ScoutTriageClassifier;
    limit?: number;
    canLinkWithoutResearch?: (db: DatabaseSync, version: number, url: string, observationKey: string) => boolean;
  },
) {
  const limit = options.limit ?? scoutTriageBatchSize;
  const candidates = readRadarDatabase(path, (db, version) =>
    version < 9 ? [] : readQueuedUntriagedJobs(db, limit),
  ) ?? [];
  if (!candidates.length) return { examined: 0, kept: 0, skipped: 0, skippedJobs: 0 };

  const decisions = await options.classify(candidates);
  const skippedJobs = writeRadarDatabase(path, (db) =>
    applyBatchDecisions(db, assertRadarSchema(db), decisions, options.canLinkWithoutResearch),
  );
  const kept = decisions.filter(({ worthFollowUp }) => worthFollowUp).length;
  return { examined: decisions.length, kept, skipped: decisions.length - kept, skippedJobs };
}

export async function runScoutTriage(
  path: string,
  options: {
    classify: ScoutTriageClassifier;
    limit: number;
    dryRun?: boolean;
    canLinkWithoutResearch?: (db: DatabaseSync, version: number, url: string, observationKey: string) => boolean;
  },
) {
  const candidates = readRadarDatabase(path, (db, version) => {
    const queued = version >= 9 ? readQueuedUntriagedJobs(db, options.limit) : [];
    if (queued.length >= options.limit) return queued;
    const seen = new Set(queued.map(({ signalUrl, observationKey }) => JSON.stringify([signalUrl, observationKey])));
    const fallback = readUnresolvedUntriagedObservations(db, options.limit)
      .filter(({ signalUrl, observationKey }) => !seen.has(JSON.stringify([signalUrl, observationKey])));
    return [...queued, ...fallback].slice(0, options.limit);
  });
  if (!candidates) throw new Error(`No Radar database at ${path}. Run ingest first.`);

  const decisions: ScoutTriageDecision[] = [];
  for (let offset = 0; offset < candidates.length; offset += scoutTriageBatchSize) {
    decisions.push(...await options.classify(candidates.slice(offset, offset + scoutTriageBatchSize)));
  }

  let skippedJobs = 0;
  if (!options.dryRun && decisions.length) {
    skippedJobs = writeRadarDatabase(path, (db) =>
      applyBatchDecisions(db, assertRadarSchema(db), decisions, options.canLinkWithoutResearch),
    );
  }
  const kept = decisions.filter(({ worthFollowUp }) => worthFollowUp).length;
  return {
    policyVersion: scoutTriagePolicyVersion,
    dryRun: Boolean(options.dryRun),
    examined: decisions.length,
    kept,
    skipped: decisions.length - kept,
    skippedJobs,
    items: decisions.map(({ name, label, source, signalUrl, worthFollowUp, score, reason }) => ({
      name, label, source, signalUrl, worthFollowUp, score, reason,
    })),
  };
}
