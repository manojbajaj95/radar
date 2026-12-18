import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { personRecordSchema, personSchema } from "@boldcap/domain/person";
import { exaPersonResearchSchema, scoutPeopleSearchSchema, type AuthorResearchInput } from "@boldcap/research/exa";
import { z } from "zod";
import { assertRadarSchema, readRadarDatabase, writeRadarDatabase } from "./database.ts";
import { conflictingHuggingFaceOwner, identifierOwnerQuery, identifierOwners, personIdentifierUrl, profileIdentifiers, verifiedHuggingFaceIdentifiers } from "./person-identifiers.ts";
import { pausedScoutSources, scoutPaused } from "@boldcap/scout/source-catalog";
import { readHuggingFaceEdition } from "@boldcap/scout/hugging-face-papers";
import { mergeEnrichedProfile, readPersonEnrichment } from "./person-research.ts";
import {
  claimScoutJob, completeScoutJob, enqueueScoutJob, releaseScoutJob, reserveScoutResearch, retryScoutJob, withScoutJobClaim, type ClaimedScoutJob,
} from "./scout-jobs.ts";
import { queueProfile, saveScoutResults } from "./scout-ingestion.ts";
import { confidentScoutIdentity, contributorName, hasScoutName, scoutDisplayName, scoutPeopleLinks, scoutResearchLinks } from "./scout-people-matches.ts";
import { collectScoutRun, resolveRun, ScoutRunError } from "./scout-run.ts";
import { readScoutTriageDecision, scoutTriagePolicyVersion } from "./scout-triage.ts";

const researchCheckpointSchema = z.union([scoutPeopleSearchSchema, exaPersonResearchSchema]);
type Research = z.infer<typeof researchCheckpointSchema>;
type EnrichInput = Extract<ClaimedScoutJob["input"], { kind: "enrich_profile" }>;
const refreshIntervalMs = 30 * 24 * 60 * 60 * 1_000;
type WorkerOptions = {
  collect: (source: string, option?: string) => ReturnType<typeof collectScoutRun>;
  research?: (input: AuthorResearchInput) => Promise<Research>;
  dailyResearchLimit?: number;
  requireTriage?: boolean;
};

export function queueScoutCollection(path: string, source: string, option?: string, retryFailed = false) {
  const run = resolveRun(source, option);
  return writeRadarDatabase(path, (db) => {
    const job = enqueueScoutJob(db, ["collect", run.source.id, run.key], { kind: "collect_source", source: run.source.id, option: run.option });
    if (job.status === "queued" && db.prepare(`
      SELECT 1 FROM scout_runs WHERE source = ? AND run_key = ? AND completed_at IS NOT NULL
    `).get(run.source.id, run.key)) {
      db.prepare(`UPDATE scout_jobs SET status = 'completed', result_json = ? WHERE id = ?`)
        .run(JSON.stringify({ alreadyCollected: true }), job.id);
      return { ...job, status: "completed" };
    }
    if (retryFailed && job.status === 'failed') {
      db.prepare("UPDATE scout_jobs SET status = 'queued', attempts = 0, available_at = ?, error = NULL WHERE id = ?")
        .run(Date.now(), job.id);
      return { ...job, status: 'queued' };
    }
    return job;
  });
}

export { ingestScoutResults as queueScoutObservations } from "./scout-ingestion.ts";

function refreshDue(db: DatabaseSync, personId: string) {
  const now = Date.now();
  const window = Math.floor(now / refreshIntervalMs);
  const recent = db.prepare(`
    SELECT MAX(moment) AS moment FROM (
      SELECT unixepoch(finished_at) * 1000 AS moment FROM person_exa_enrichments WHERE person_id = ? AND status = 'completed'
      UNION ALL SELECT created_at FROM scout_jobs WHERE job_key IN (
        json_array('enrich', 'person', ?), json_array('enrich', 'person', ?, ?), json_array('enrich', 'person', ?, ?)
      ) AND status = 'completed'
    )
  `).get(personId, personId, personId, String(window), personId, String(window - 1))?.moment;
  return typeof recent === "number" && now - recent >= refreshIntervalMs;
}

export function queueScoutBackfill(path: string, limit: number, automatic = false) {
  return writeRadarDatabase(path, (db) => {
    const version = assertRadarSchema(db);
    if (automatic) {
      const day = new Date().toISOString().slice(0, 10);
      const used = Number(db.prepare("SELECT requests FROM scout_exa_daily_usage WHERE day = ?").get(day)?.requests ?? 0);
      const pending = Number(db.prepare(`
        SELECT COUNT(*) AS count FROM scout_jobs WHERE status IN ('queued', 'running')
        AND json_extract(input_json, '$.priority') = 'backfill'
      `).get()?.count);
      limit = Math.min(limit - used, 20 - pending);
      if (limit <= 0) return { queued: 0 };
    }
    const candidates = db.prepare(`
      WITH candidates AS (
        SELECT p.person_id, p.signal_url, p.observation_key, p.first_seen_at, s.source,
          row_number() OVER (
            PARTITION BY coalesce(p.person_id, json_array(p.signal_url, p.observation_key))
            ORDER BY p.first_seen_at DESC, p.signal_url, p.observation_key
          ) AS position
        FROM signal_people p JOIN signals s ON s.url = p.signal_url
        WHERE p.resolution_status <> 'conflict' AND s.source NOT IN (${pausedScoutSources.map(() => "?").join(",")})
          AND NOT EXISTS (SELECT 1 FROM scout_jobs WHERE job_key = json_array('enrich', 'observation', p.signal_url, p.observation_key))
          AND (p.person_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM scout_jobs WHERE job_key = json_array('enrich', 'person', p.person_id)))
          AND NOT EXISTS (
            SELECT 1 FROM scout_follow_up_decisions d
            WHERE d.signal_url = p.signal_url AND d.observation_key = p.observation_key
              AND d.policy_version = ? AND d.worth_follow_up = 0
          )
      )
      SELECT person_id, signal_url, observation_key FROM candidates WHERE position = 1
      ORDER BY row_number() OVER (PARTITION BY source ORDER BY first_seen_at DESC, signal_url, observation_key), source
    `);
    const selected: { url: string; key: string; personId: string | null }[] = [];
    for (const row of candidates.iterate(...pausedScoutSources, scoutTriagePolicyVersion)) {
      const personId = typeof row.person_id === "string" ? row.person_id : null;
      if (personId && readPersonEnrichment(db, version, personId)) continue;
      selected.push({ personId, url: String(row.signal_url), key: String(row.observation_key) });
      if (selected.length === limit) break;
    }
    for (const { url, key, personId } of selected) queueProfile(db, url, key, personId, "backfill");
    return { queued: selected.length };
  });
}

function readObservation(db: DatabaseSync, { url, observationKey }: EnrichInput) {
  const row = db.prepare(`
    SELECT p.person_id, p.observed_profile_json, p.resolution_status, s.source, s.title, s.occurred_at,
      json_extract(s.extra_json, '$.paperId') AS paper_id, EXISTS (
        SELECT 1 FROM signal_people peer WHERE peer.signal_url = p.signal_url AND peer.observation_key <> p.observation_key
        AND json_extract(peer.observed_profile_json, '$.name') = json_extract(p.observed_profile_json, '$.name') COLLATE NOCASE
      ) AS duplicate_name
    FROM signal_people p JOIN signals s ON s.url = p.signal_url
    WHERE p.signal_url = ? AND p.observation_key = ?
  `).get(url, observationKey);
  if (!row) throw new Error("The Scout observation is missing.");
  return {
    person: personSchema.parse(JSON.parse(String(row.observed_profile_json))),
    personId: typeof row.person_id === "string" ? row.person_id : null,
    status: String(row.resolution_status),
    source: String(row.source),
    title: String(row.title),
    paperId: typeof row.paper_id === "string" ? row.paper_id : undefined,
    duplicateName: row.duplicate_name === 1,
    occurredAt: typeof row.occurred_at === "string" ? row.occurred_at : undefined,
  };
}

function paperPerson(db: DatabaseSync, input: EnrichInput, observation: ReturnType<typeof readObservation>) {
  if (!observation.paperId || (observation.source !== 'arxiv' && observation.source !== 'hugging-face-papers')) return;
  const name = observation.person.name;
  const authors = db.prepare(`
    SELECT DISTINCT p.person_id FROM signals s JOIN signal_people p ON p.signal_url = s.url
    WHERE s.source IN ('arxiv', 'hugging-face-papers') AND s.source <> ?
      AND json_extract(s.extra_json, '$.paperId') = ? AND s.title = ? COLLATE NOCASE
      AND p.person_id IS NOT NULL AND json_extract(p.observed_profile_json, '$.name') = ? COLLATE NOCASE
      AND (SELECT COUNT(*) FROM signal_people peer WHERE peer.signal_url = s.url
        AND json_extract(peer.observed_profile_json, '$.name') = ? COLLATE NOCASE) = 1
      AND (SELECT COUNT(*) FROM signal_people peer WHERE peer.signal_url = ?
        AND json_extract(peer.observed_profile_json, '$.name') = ? COLLATE NOCASE) = 1
  `).all(observation.source, observation.paperId, observation.title, name, name, input.url, name);
  return authors.length === 1 ? String(authors[0].person_id) : undefined;
}

function cachedPersonEnrichment(db: DatabaseSync, version: number, input: EnrichInput) {
  const observation = readObservation(db, input);
  const identifiers = profileIdentifiers(observation.person, input.url);
  const owners = identifierOwners(identifiers, db.prepare(identifierOwnerQuery));
  const previousAuthor = paperPerson(db, input, observation);
  const matches = [...new Set([observation.personId, ...owners.keys(), previousAuthor].filter(Boolean))];
  const personId = matches.length === 1 && !conflictingHuggingFaceOwner(db, identifiers) ? matches[0] : undefined;
  const cached = personId && !input.refresh && !refreshDue(db, personId) ? readPersonEnrichment(db, version, personId) : undefined;
  return { observation, personId, cached };
}

export function canLinkObservationWithoutResearch(db: DatabaseSync, version: number, url: string, observationKey: string) {
  return Boolean(cachedPersonEnrichment(db, version, { kind: "enrich_profile", url, observationKey }).cached);
}

function researchInput(db: DatabaseSync, version: number, input: EnrichInput) {
  const { observation, personId, cached } = cachedPersonEnrichment(db, version, input);
  const triage = readScoutTriageDecision(db, input.url, input.observationKey);
  const profiles = personId
    ? db.prepare("SELECT kind, value FROM person_identifiers WHERE person_id = ?").all(personId)
      .flatMap(({ kind, value }) => personIdentifierUrl(String(kind), String(value)) ?? [])
    : [];
  const others = db.prepare(`
    SELECT DISTINCT json_extract(observed_profile_json, '$.name') AS name
    FROM signal_people WHERE signal_url = ? AND observation_key <> ? LIMIT 7
  `).all(input.url, input.observationKey).map(({ name }) => String(name)).filter((name) => name !== observation.person.name);
  const sourceLinks = observation.person.links ?? [];
  const affiliations = observation.person.companyAffiliations ?? [];
  const sourceProfileUrls = [...new Set(sourceLinks.map(({ url }) => url))];
  const clues: AuthorResearchInput = {
    url: input.url, name: observation.person.name, title: observation.title,
    source: observation.source, occurredAt: observation.occurredAt, paperId: observation.paperId,
    knownProfileUrls: [...new Set([...profiles, ...sourceProfileUrls])],
    sourceProfileUrls,
    sourceEvidenceUrls: [...new Set([...sourceLinks, ...affiliations].flatMap(({ evidenceUrls }) => evidenceUrls))],
    sourceAffiliations: [...new Set(affiliations.flatMap(({ organizationName }) => organizationName ?? []))],
    otherObservedPeople: others.slice(0, 6),
  };
  return { cached, triage, clues };
}

function applyProfile(db: DatabaseSync, input: EnrichInput, research: Research) {
  const observation = readObservation(db, input);
  const sourceLinks = (observation.person.links ?? []).filter((link) => verifiedHuggingFaceIdentifiers(link).length);
  const deepResearch = "kind" in research ? undefined : research;
  const displayName = "kind" in research
    ? scoutDisplayName(observation.person, research)
    : contributorName(observation.person, research);
  const person = displayName && displayName !== observation.person.name
    ? { ...observation.person, name: displayName, aliases: [...new Set([...(observation.person.aliases ?? []), observation.person.name])] }
    : observation.person;
  const researchedLinks = "kind" in research
    ? scoutPeopleLinks(research, person, input.url, observation.duplicateName)
    : scoutResearchLinks(research);
  const links = [...researchedLinks.filter(({ kind }) => kind !== "hugging-face"), ...sourceLinks];
  const enriched = { ...person, links: [...(person.links ?? []), ...links] };
  const identifiers = profileIdentifiers(enriched, input.url);
  const owners = identifierOwners(identifiers, db.prepare(identifierOwnerQuery));
  const previousAuthor = paperPerson(db, input, observation);
  const matches = [...new Set([observation.personId, ...owners.keys(), previousAuthor].filter(Boolean))];
  const conflictingProfiles = new Set(identifiers.map(({ kind }) => kind)).size !== identifiers.length;
  if (conflictingProfiles || matches.length > 1 || conflictingHuggingFaceOwner(db, identifiers)) {
    db.prepare(`UPDATE signal_people SET resolution_status = 'conflict'
      WHERE signal_url = ? AND observation_key = ? AND person_id IS NULL`).run(input.url, input.observationKey);
    return { outcome: "identity_conflict", personId: observation.personId, candidatePersonIds: matches };
  }

  const existing = matches[0];
  const supported = deepResearch && confidentScoutIdentity(deepResearch);
  if (!existing && (!supported || !hasScoutName(enriched) || !identifiers.length)) {
    return { outcome: "unresolved", personId: null };
  }
  const id = existing ?? randomUUID();
  const now = new Date().toISOString();
  if (!existing) {
    const { name, status, summary, notes, ...details } = personRecordSchema.omit({ id: true }).parse({ ...person, status: "new" });
    db.prepare(`
      INSERT INTO people (id, name, status, summary, notes, profile_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, name, status, summary ?? null, notes ?? null, JSON.stringify(details), now, now);
  }

  const saveIdentifier = db.prepare(`
    INSERT INTO person_identifiers (kind, value, person_id, evidence_url) VALUES (?, ?, ?, ?)
    ON CONFLICT(kind, value) DO NOTHING
  `);
  for (const { kind, value, evidenceUrl } of identifiers) saveIdentifier.run(kind, value, id, evidenceUrl);

  if (supported || links.length) {
    const row = db.prepare("SELECT name, summary, profile_json FROM people WHERE id = ?").get(id)!;
    const { name, summary, profile_json } = row;
    const findings = supported ? deepResearch : { exaIdentityStatus: "unresolved" as const, findings: [] };
    const updated = mergeEnrichedProfile(id, { name, summary, profile_json }, findings, links, now);
    if (updated) db.prepare("UPDATE people SET summary = ?, profile_json = ?, updated_at = ? WHERE id = ?")
      .run(updated.summary, updated.profileJson, now, id);
    if (supported) db.prepare(`
      INSERT INTO person_exa_enrichments (person_id, status, claim_id, requested_at, finished_at, result_json)
      VALUES (?, 'completed', ?, ?, ?, ?)
      ON CONFLICT(person_id) DO UPDATE SET status = 'completed', claim_id = excluded.claim_id,
        requested_at = excluded.requested_at, finished_at = excluded.finished_at, result_json = excluded.result_json
      WHERE person_exa_enrichments.status = 'failed' OR (? AND person_exa_enrichments.status = 'completed')
    `).run(id, randomUUID(), now, now, JSON.stringify(deepResearch), Number(input.refresh || refreshDue(db, id)));
  }
  db.prepare(`
    UPDATE signal_people SET person_id = ?, resolution_status = 'linked' WHERE signal_url = ? AND observation_key = ?
  `).run(id, input.url, input.observationKey);
  return { outcome: existing ? "linked" : "created", personId: id };
}

export async function backfillHuggingFaceClaims(path: string, date: string, limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 25) throw new Error("The claim backfill limit must be 1–25.");
  const edition = await readHuggingFaceEdition(date);
  const claims = new Map(edition.map(({ signal, people }) => [signal.url, people.flatMap(({ name, links }) =>
    (links ?? []).filter((link) => link.accountId && verifiedHuggingFaceIdentifiers(link).length).map((link) => ({ name, link })),
  )]));
  return writeRadarDatabase(path, (db) => {
    const rows = db.prepare(`
      SELECT p.signal_url, p.observation_key, p.observed_profile_json, j.id AS job_id, j.status, j.checkpoint_json
      FROM signal_people p JOIN signals s ON s.url = p.signal_url
      LEFT JOIN scout_jobs j ON j.job_key = json_array('enrich', 'observation', p.signal_url, p.observation_key)
      WHERE s.source = 'hugging-face-papers' AND json_extract(s.extra_json, '$.featuredOn') = ?
        AND EXISTS (SELECT 1 FROM json_each(p.observed_profile_json, '$.links')
          WHERE json_extract(value, '$.kind') = 'hugging-face')
      ORDER BY (j.checkpoint_json IS NOT NULL) DESC, p.signal_url, p.observation_key
    `).all(date);
    const report = { examined: 0, updated: 0, reusedResearch: 0, pending: 0, conflicts: 0 };
    for (const row of rows) {
      const url = String(row.signal_url);
      const person = personSchema.parse(JSON.parse(String(row.observed_profile_json)));
      const savedLink = person.links?.find((link) => verifiedHuggingFaceIdentifiers(link).length);
      const matches = claims.get(url)?.filter(({ name, link }) => name === person.name && link.url === savedLink?.url);
      if (!savedLink || matches?.length !== 1 || row.status === 'running') continue;
      const accountId = matches[0].link.accountId;
      report.examined++;
      if (savedLink.accountId !== accountId) {
        if (savedLink.accountId) {
          report.conflicts++;
        } else {
          savedLink.accountId = accountId;
          const observationKey = String(row.observation_key);
          db.prepare('UPDATE signal_people SET observed_profile_json = ? WHERE signal_url = ? AND observation_key = ?')
            .run(JSON.stringify(person), url, observationKey);
          report.updated++;
          const research = researchCheckpointSchema.safeParse(row.checkpoint_json ? JSON.parse(String(row.checkpoint_json)) : null);
          if (research.success && row.status === 'completed') {
            const result = applyProfile(db, { kind: 'enrich_profile', url, observationKey }, research.data);
            db.prepare('UPDATE scout_jobs SET result_json = ? WHERE id = ?').run(JSON.stringify(result), row.job_id);
            report.reusedResearch++;
            if (result.outcome === 'identity_conflict') report.conflicts++;
          } else {
            queueProfile(db, url, observationKey, null);
            report.pending++;
          }
        }
      }
      if (report.examined >= limit) break;
    }
    return report;
  });
}

export async function processScoutJob(path: string, options: WorkerOptions) {
  const job = claimScoutJob(path, !!options.research, options.dailyResearchLimit ?? 100, options.requireTriage ?? false);
  if (!job) return;
  const { input } = job;
  try {
    // Jobs queued before a source was paused must not collect or spend research credits.
    if (scoutPaused(job.source)) {
      const skipped = withScoutJobClaim(path, job, (db) => {
        completeScoutJob(db, job, { outcome: "source_disabled" });
        return true;
      });
      return { id: job.id, status: skipped ? "completed" : "lease_expired" };
    }
    if (input.kind === "collect_source") {
      const run = resolveRun(input.source, input.option);
      const results = await options.collect(input.source, input.option);
      if (!results.length && (run.source.input === "date" || run.source.input === "year")) {
        return { id: job.id, status: retryScoutJob(path, job, "The source returned an empty edition.") ?? "lease_expired" };
      }
      const finished = withScoutJobClaim(path, job, (db) => {
        const saveChild = db.prepare('INSERT INTO scout_job_children VALUES (?, ?) ON CONFLICT DO NOTHING');
        const report = saveScoutResults(db, results, {
          onQueued(childId) {
            saveChild.run(job.id, childId);
          },
        });
        completeScoutJob(db, job, { ...report, completedAt: new Date().toISOString() });
        return true;
      });
      return { id: job.id, status: finished ? "completed" : "lease_expired" };
    }

    let research: Research;
    if (job.checkpoint !== undefined) {
      research = researchCheckpointSchema.parse(job.checkpoint);
    } else {
      const prepared = readRadarDatabase(path, (db, version) => researchInput(db, version, input))!;
      if (prepared.cached) research = prepared.cached;
      else if (options.requireTriage && prepared.triage && !prepared.triage.worthFollowUp) {
        const skipped = withScoutJobClaim(path, job, (db) => {
          completeScoutJob(db, job, { outcome: "skipped_triage", reason: prepared.triage!.reason });
          return true;
        });
        return { id: job.id, status: skipped ? "completed" : "lease_expired" };
      } else if (options.requireTriage && !prepared.triage) {
        return { id: job.id, status: releaseScoutJob(path, job, "Waiting for Scout triage.") ?? "lease_expired" };
      } else if (options.research) {
        const reservation = reserveScoutResearch(path, job, options.dailyResearchLimit ?? 100);
        if (reservation !== "reserved") return { id: job.id, status: reservation ?? "lease_expired" };
        research = await options.research(prepared.clues);
      } else throw new Error("Scout research is unavailable.");

      const saved = withScoutJobClaim(path, job, (db) => {
        db.prepare("UPDATE scout_jobs SET checkpoint_json = ? WHERE id = ?").run(JSON.stringify(research), job.id);
        return true;
      });
      if (!saved) return { id: job.id, status: "lease_expired" };
    }
    const finished = withScoutJobClaim(path, job, (db) => {
      completeScoutJob(db, job, applyProfile(db, input, research));
      return true;
    });
    return { id: job.id, status: finished ? "completed" : "lease_expired" };
  } catch (error) {
    const message = error instanceof ScoutRunError ? error.message
      : input.kind === "collect_source" ? "Scout collection failed." : "Scout enrichment or profile save failed.";
    return { id: job.id, status: retryScoutJob(path, job, message) ?? "lease_expired" };
  }
}
