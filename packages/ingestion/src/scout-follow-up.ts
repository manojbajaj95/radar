import { personSchema } from "@boldcap/domain/person";
import type { AuthorResearchInput, researchScoutAuthor } from "@boldcap/research/exa";
import { z } from "zod";
import { readRadarDatabase, writeRadarDatabase } from "./database.ts";
import { enrichmentBatchSchema, reviewedProfileLinksSchema, saveScoutEnrichment } from "./scout-enrichment-store.ts";
import { initialFollowUpReason, readScoutSignal } from "./scout-enrichment.ts";

type Research = (input: AuthorResearchInput) => ReturnType<typeof researchScoutAuthor>;
type Reviews = z.infer<typeof reviewedProfileLinksSchema>;
type Options = { limit: number; research?: Research; reviewed?: Reviews; retry?: boolean };
const jobLeaseMs = 5 * 60_000;
const personKey = (id: string) => JSON.stringify(["person", id]);
const observationKey = (url: string, key: string) => JSON.stringify(["observation", url, key]);

function saveDefaultDecisions(path: string, url: string) {
  writeRadarDatabase(path, (db) => {
    db.prepare(`
      INSERT INTO scout_follow_up_decisions
        (signal_url, observation_key, policy_version, worth_follow_up, reason, decided_at)
      SELECT p.signal_url, p.observation_key, 'allow-all-v1', 1, ?, ?
      FROM signal_people p WHERE p.signal_url = ? AND NOT EXISTS (
        SELECT 1 FROM scout_follow_up_decisions d
        WHERE d.signal_url = p.signal_url AND d.observation_key = p.observation_key
      )
    `).run(initialFollowUpReason, new Date().toISOString(), url);
  });
}

function readFollowUps(path: string, url: string) {
  const result = readRadarDatabase(path, (db, version) => readScoutSignal(db, url, version));
  if (!result) throw new Error("The Radar database does not exist. Run ingest first.");
  const { people, ...signal } = result;
  return { signal, people };
}

function applyReviewedIdentities(path: string, url: string, reviews: Reviews) {
  if (!reviews.length) return;
  const batches = readRadarDatabase(path, (db) => {
    const find = db.prepare("SELECT result_json FROM scout_exa_jobs WHERE job_key = ? AND status = 'completed'");
    const grouped = new Map<string, z.infer<typeof enrichmentBatchSchema>>();
    for (const review of reviews) {
      if (review.signalUrl !== url) throw new Error("A reviewed profile belongs to a different signal.");
      const result = find.get(observationKey(url, review.observationKey));
      if (typeof result?.result_json !== "string") throw new Error("Run follow-up before applying a reviewed profile.");
      const batch = enrichmentBatchSchema.parse(JSON.parse(result.result_json));
      const group = grouped.get(batch.researchedAt);
      if (group) group.items.push(...batch.items);
      else grouped.set(batch.researchedAt, batch);
    }
    return [...grouped.values()];
  });
  if (!batches) throw new Error("The Radar database does not exist.");
  return saveScoutEnrichment(path, batches, reviews);
}

export async function runScoutFollowUp(path: string, url: string, options: Options) {
  const initial = readFollowUps(path, url);
  if (options.research) saveDefaultDecisions(path, url);
  const applied = options.research && options.reviewed ? applyReviewedIdentities(path, url, options.reviewed) : undefined;
  const { signal, people } = options.research ? readFollowUps(path, url) : initial;
  const report = { signal, applied, calls: 0, reusedResearch: 0, excludedByReason: Object.create(null) as Record<string, number>,
    items: [] as { name: string; observationKey: string; personId: string | null; worthFollowUp: boolean; reason: string; status: string; result?: unknown }[] };
  const excludedPeople = new Map<string, Set<string>>();
  const seen = new Set<string>();
  for (const { name, status, personId, observationKey: key, worthFollowUp, reason } of people) {
    const item = { name, observationKey: key, personId, worthFollowUp, reason };
    if (!worthFollowUp) {
      report.excludedByReason[reason] = (report.excludedByReason[reason] ?? 0) + 1;
      if (personId) {
        const ids = excludedPeople.get(reason) ?? new Set<string>();
        ids.add(personId);
        excludedPeople.set(reason, ids);
      }
      report.items.push({ ...item, status: "excluded" });
      continue;
    }
    if (status === "conflict") {
      report.items.push({ ...item, status: "identity-conflict" });
      continue;
    }
    const jobKey = personId ? personKey(personId) : observationKey(url, key);
    if (seen.has(jobKey)) continue;
    seen.add(jobKey);

    if (!options.research || report.calls >= options.limit) {
      const prior = readRadarDatabase(path, (db, version) => version >= 5
        ? db.prepare("SELECT status, result_json FROM scout_exa_jobs WHERE job_key = ?").get(jobKey) : undefined);
      report.items.push({ ...item, status: String(prior?.status ?? "pending"),
        result: typeof prior?.result_json === "string" ? JSON.parse(prior.result_json) : undefined });
      continue;
    }

    const claim = writeRadarDatabase(path, (db) => {
      const find = db.prepare("SELECT status, result_json, requested_at FROM scout_exa_jobs WHERE job_key = ?");
      const existing = find.get(jobKey);
      const now = Date.now();
      const stale = existing?.status === "running" && Date.parse(String(existing.requested_at)) <= now - jobLeaseMs;
      if (existing && !(options.retry && (existing.status === "failed" || stale))) return { existing };
      const profile = personId ? db.prepare("SELECT profile_json FROM people WHERE id = ?").get(personId)?.profile_json : null;
      const profileUrls = typeof profile === "string"
        ? personSchema.parse({ ...JSON.parse(profile), name }).links?.map(({ url }) => url) ?? []
        : [];
      const prior = personId ? db.prepare(`
        SELECT result_json, researched_at FROM scout_author_enrichments
        WHERE person_id = ? AND approved_profile_url IS NOT NULL
          AND json_extract(result_json, '$.exaIdentityStatus') = 'matched'
          AND json_type(result_json, '$.findings') = 'array'
        ORDER BY researched_at DESC LIMIT 1
      `).get(personId) : undefined;

      const requestedAt = new Date(now).toISOString();
      db.prepare(`
        INSERT INTO scout_exa_jobs (job_key, signal_url, observation_key, person_id, status, requested_at)
        VALUES (?, ?, ?, ?, 'running', ?)
        ON CONFLICT(job_key) DO UPDATE SET status = 'running', requested_at = excluded.requested_at,
          signal_url = excluded.signal_url, observation_key = excluded.observation_key,
          finished_at = NULL, result_json = NULL
      `).run(jobKey, url, key, personId, requestedAt);
      return { requestedAt, profileUrls, prior: typeof prior?.result_json === "string" ? {
        result: JSON.parse(prior.result_json) as Awaited<ReturnType<Research>>,
        researchedAt: String(prior.researched_at),
      } : undefined };
    });
    if (claim.existing) {
      report.items.push({ ...item, status: String(claim.existing.status),
        result: typeof claim.existing.result_json === "string" ? JSON.parse(claim.existing.result_json) : undefined });
      continue;
    }

    let jobStatus = "completed";
    let result: unknown;
    let summary: string | undefined;
    try {
      if (claim.prior) report.reusedResearch++;
      else report.calls++;
      const researched = claim.prior?.result ?? await options.research({
        ...signal, name, knownProfileUrls: claim.profileUrls,
        otherObservedPeople: [...new Set(people.map((person) => person.name))].filter((other) => other !== name).slice(0, 6),
      });
      const researchedAt = claim.prior?.researchedAt ?? new Date().toISOString();
      result = personId ? { personId, signal, researchedAt, ...researched }
        : enrichmentBatchSchema.parse({ signal, researchedAt, items: [{ name, observationKey: key, status: "completed", ...researched }] });
      if (personId && researched.exaIdentityStatus === "matched") {
        summary = researched.findings.find(({ field, confidence }) => field === "summary" && confidence === "high")?.value;
      }
    } catch (error) {
      jobStatus = "failed";
      result = { error: error instanceof Error ? error.message : "Exa research failed." };
    }
    const outcome = writeRadarDatabase(path, (db) => {
      const finishedAt = new Date().toISOString();
      const finished = db.prepare(`
        UPDATE scout_exa_jobs SET status = ?, finished_at = ?, result_json = ?
        WHERE job_key = ? AND status = 'running' AND requested_at = ?
      `).run(jobStatus, finishedAt, JSON.stringify(result), jobKey, claim.requestedAt);
      if (!finished.changes) {
        const current = db.prepare("SELECT status, result_json FROM scout_exa_jobs WHERE job_key = ?").get(jobKey);
        return { status: String(current?.status ?? "pending"),
          result: typeof current?.result_json === "string" ? JSON.parse(current.result_json) : undefined };
      }
      if (personId && summary) db.prepare(`
        UPDATE people SET summary = ?, updated_at = ? WHERE id = ? AND (summary IS NULL OR trim(summary) = '')
      `).run(summary, finishedAt, personId);
      return { status: jobStatus, result };
    });
    report.items.push({ ...item, ...outcome });
  }
  return { ...report, excludedPeopleByReason: Object.fromEntries([...excludedPeople].map(([reason, ids]) => [reason, ids.size])) };
}
