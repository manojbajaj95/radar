import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { personRecordSchema, personSchema } from "@boldcap/domain/person";
import { scoutAuthorFindingSchema, scoutIdentityStatusSchema } from "@boldcap/research/exa";
import { z } from "zod";
import { hasScoutName } from "./scout-people-matches.ts";
import { migrateRadarDatabase } from "./database.ts";
import { identifierOwnerQuery, identifierOwners, profileIdentifiers } from "./person-identifiers.ts";

const observation = z.object({ name: z.string().trim().min(1), observationKey: z.string().regex(/^[a-f0-9]{64}$/) });
const enrichmentItemSchema = z.discriminatedUnion("status", [
  observation.extend({
    status: z.literal("completed"),
    exaIdentityStatus: scoutIdentityStatusSchema,
    findings: z.array(scoutAuthorFindingSchema),
  }),
  observation.extend({ status: z.literal("error"), error: z.string() }),
]);
export const enrichmentBatchSchema = z.object({
  signal: z.object({ url: z.httpUrl(), title: z.string().min(1), source: z.string().min(1) }),
  researchedAt: z.iso.datetime(),
  items: z.array(enrichmentItemSchema),
});

export const reviewedProfileLinksSchema = z.array(z.object({
  signalUrl: z.httpUrl(),
  observationKey: observation.shape.observationKey,
  profileUrl: z.httpUrl(),
  evidenceUrls: z.array(z.httpUrl()).min(1),
}));

type Batch = z.infer<typeof enrichmentBatchSchema>;
type ReviewedProfileLink = z.infer<typeof reviewedProfileLinksSchema>[number];

export function saveScoutEnrichment(path: string, batches: Batch[], reviewedLinks: ReviewedProfileLink[]) {
  const reviewedByObservation = new Map(reviewedLinks.map((link) => [
    JSON.stringify([link.signalUrl, link.observationKey]), link,
  ]));
  if (reviewedByObservation.size !== reviewedLinks.length) throw new Error("Each observation accepts one reviewed profile.");

  const db = new DatabaseSync(path, { enableForeignKeyConstraints: true, timeout: 5000 });
  let transactionOpen = false;
  try {
    db.exec("BEGIN IMMEDIATE");
    transactionOpen = true;
    migrateRadarDatabase(db);
    const findObservation = db.prepare(`
      SELECT p.observed_profile_json, p.person_id, p.resolution_status, s.title, s.source
      FROM signal_people p JOIN signals s ON s.url = p.signal_url
      WHERE p.signal_url = ? AND p.observation_key = ?
    `);
    const findResult = db.prepare(`
      SELECT approved_profile_url, result_json FROM scout_author_enrichments
      WHERE signal_url = ? AND observation_key = ? AND researched_at = ?
    `);
    const saveResult = db.prepare(`
      INSERT INTO scout_author_enrichments
        (signal_url, observation_key, researched_at, result_json, approved_profile_url, person_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const approveResult = db.prepare(`
      UPDATE scout_author_enrichments
      SET approved_profile_url = ?, person_id = ?,
        result_json = json_set(result_json, '$.reviewedLink', json(?), '$.reviewedAt', ?)
      WHERE signal_url = ? AND observation_key = ? AND researched_at = ?
    `);
    const findOwner = db.prepare(identifierOwnerQuery);
    const createPerson = db.prepare(`
      INSERT INTO people (id, name, status, summary, notes, profile_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
    `);
    const saveIdentifier = db.prepare("INSERT INTO person_identifiers (kind, value, person_id, evidence_url) VALUES (?, ?, ?, ?)");
    const linkObservation = db.prepare(`
      UPDATE signal_people SET person_id = ?, resolution_status = 'linked' WHERE signal_url = ? AND observation_key = ?
    `);
    const savedAt = new Date().toISOString();
    const report = { saved: 0, alreadySaved: 0, approved: 0, peopleCreated: 0, linked: 0, exaSummaries: 0, sourceSummaries: 0, researchErrors: 0 };
    const seen = new Set<string>();

    for (const { signal, researchedAt, items } of batches) {
      for (const submitted of items) {
        const { observationKey, name } = submitted;
        const key = JSON.stringify([signal.url, observationKey]);
        if (seen.has(key)) throw new Error("A batch contains repeated author observations.");
        seen.add(key);
        const reviewedLink = reviewedByObservation.get(key);
        const profileUrl = reviewedLink?.profileUrl ?? null;
        reviewedByObservation.delete(key);
        const current = findObservation.get(signal.url, observationKey);
        if (!current || current.title !== signal.title || current.source !== signal.source ||
            personSchema.parse(JSON.parse(String(current.observed_profile_json))).name !== name) {
          throw new Error(`The saved Scout evidence changed for ${name}. Run a fresh preview.`);
        }
        const previous = findResult.get(signal.url, observationKey, researchedAt);
        if (previous && (!reviewedLink || previous.approved_profile_url !== null)) {
          if (reviewedLink && previous.approved_profile_url !== profileUrl) {
            throw new Error(`This result was saved with a different profile decision for ${name}.`);
          }
          report.alreadySaved++;
          continue;
        }

        const item = previous ? enrichmentItemSchema.parse(JSON.parse(String(previous.result_json))) : submitted;
        const exaSummary = item.status === "completed" ? item.findings.find(({ field }) => field === "summary") : undefined;
        const sourceSummary = {
          field: "summary",
          value: `Scout lists ${name} in connection with “${signal.title}.”`,
          citations: [{ url: signal.url, title: signal.title }],
          confidence: null,
        };
        const summary = exaSummary ?? sourceSummary;
        let personId = typeof current.person_id === "string" ? current.person_id : null;
        if (reviewedLink) {
          const profile = item.status === "completed" && item.exaIdentityStatus === "matched"
            ? item.findings.find(({ field, value, confidence }) =>
              (field === "linkedin" || field === "github" || field === "orcid") && value === reviewedLink.profileUrl && confidence === "high")
            : undefined;
          if (!profile || (profile.field !== "linkedin" && profile.field !== "github" && profile.field !== "orcid") ||
              current.resolution_status === "conflict") {
            throw new Error(`The reviewed link lacks eligible cited evidence for ${name}.`);
          }
          const person = personRecordSchema.parse({
            id: randomUUID(),
            name,
            links: [{
              kind: profile.field,
              url: reviewedLink.profileUrl,
              evidenceUrls: [...new Set([...reviewedLink.evidenceUrls, ...profile.citations.map(({ url }) => url)])],
            }],
          });
          const identifiers = profileIdentifiers(person, signal.url);
          if (identifiers.length !== 1) throw new Error(`Radar does not recognize the reviewed profile for ${name}.`);
          const owner = identifierOwners(identifiers, findOwner).values().next().value;
          if ((personId && owner?.id !== personId) ||
              (owner && owner.name.normalize("NFC").toLowerCase() !== name.normalize("NFC").toLowerCase())) {
            throw new Error(`The reviewed profile conflicts with an existing Person for ${name}.`);
          }
          if (!owner) {
            const observed = personSchema.parse(JSON.parse(String(current.observed_profile_json)));
            if (!hasScoutName(observed) || !hasScoutName(person)) throw new Error("A reviewed Scout profile requires a name.");
            const { id, name: personName, status, ...details } = person;
            createPerson.run(id, personName, status, exaSummary?.confidence === "high" ? exaSummary.value : sourceSummary.value,
              JSON.stringify(details), savedAt, savedAt);
            for (const { kind, value, evidenceUrl } of identifiers) saveIdentifier.run(kind, value, id, evidenceUrl);
            report.peopleCreated++;
          }
          if (!personId) {
            personId = owner?.id ?? person.id;
            linkObservation.run(personId, signal.url, observationKey);
            report.linked++;
          }
          report.approved++;
          if (previous) {
            approveResult.run(profileUrl, personId, JSON.stringify(reviewedLink), savedAt, signal.url, observationKey, researchedAt);
            continue;
          }
        }
        saveResult.run(signal.url, observationKey, researchedAt,
          JSON.stringify({ ...item, summary, summarySource: exaSummary ? "exa" : "scout",
            ...(reviewedLink && { reviewedLink, reviewedAt: savedAt }) }), profileUrl, personId);
        report.saved++;
        if (exaSummary) report.exaSummaries++;
        else report.sourceSummaries++;
        if (item.status === "error") report.researchErrors++;
      }
    }
    if (reviewedByObservation.size) throw new Error("Some reviewed links did not match the supplied batch.");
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
