import { randomUUID } from "node:crypto";
import { personRecordSchema } from "@boldcap/domain/person";
import { normalizeAuthorName } from "@boldcap/scout/conference-paper-candidate";
import {
  conferenceOrcidLinkSchema, conferenceOrcidSnapshotUrl, conferenceOrcidYear, type ConferenceOrcidSource,
} from "@boldcap/scout/conference-orcid-identities";
import { virtualConferenceCatalogUrl } from "@boldcap/scout/conference-papers";
import { writeRadarDatabase } from "./database.ts";
import { hasScoutName } from "./scout-people-matches.ts";
import { identifierOwnerQuery } from "./person-identifiers.ts";

export function linkConferenceOrcidAuthors(path: string, source: ConferenceOrcidSource, input: unknown, seed = false) {
  const candidates = conferenceOrcidLinkSchema.array().min(1).parse(input);
  const snapshotUrl = conferenceOrcidSnapshotUrl(source);
  if (candidates.some((candidate) => candidate.openReviewSnapshotUrl !== snapshotUrl ||
    (source === "icml" && !candidate.roster))) {
    throw new Error(`The evidence does not match the ${source.toUpperCase()} authorship snapshot.`);
  }
  const keys = new Set(candidates.map(({ forumId, name }) => JSON.stringify([forumId, normalizeAuthorName(name)])));
  if (keys.size !== candidates.length) throw new Error("Conference identity evidence contains repeated paper authors.");

  return writeRadarDatabase(path, (db) => {
    const findSignal = db.prepare("SELECT title, extra_json FROM signals WHERE url = ? AND source = ?");
    const findAuthors = db.prepare(`
      SELECT observation_key, person_id, resolution_status, json_extract(observed_profile_json, '$.name') AS name
      FROM signal_people WHERE signal_url = ?
    `);
    const findOwner = db.prepare(identifierOwnerQuery);
    const namesWithoutOrcid = new Set(seed ? db.prepare(`
      SELECT p.name FROM people p
      WHERE p.id NOT IN (SELECT person_id FROM person_identifiers WHERE kind = 'orcid')
    `).all().map(({ name }) => normalizeAuthorName(String(name)).toLowerCase()) : []);
    const savePerson = db.prepare(`
      INSERT INTO people (id, name, status, profile_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const saveOrcid = db.prepare(`
      INSERT INTO person_identifiers (kind, value, person_id, evidence_url)
      VALUES ('orcid', ?, ?, ?)
    `);
    const linkAuthor = db.prepare(`
      UPDATE signal_people SET person_id = ?, resolution_status = 'linked'
      WHERE signal_url = ? AND observation_key = ? AND resolution_status = 'unresolved' AND person_id IS NULL
    `);
    const saveEvidence = db.prepare(`
      INSERT INTO scout_author_enrichments
        (signal_url, observation_key, researched_at, result_json, approved_profile_url, person_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const at = new Date().toISOString();
    const catalogUrl = virtualConferenceCatalogUrl(source, conferenceOrcidYear);
    const linkedPeople = new Set<string>();
    const report = { candidates: candidates.length, linked: 0, alreadyLinked: 0, missingObservation: 0, missingOwner: 0,
      conflicts: 0, peopleCreated: 0, possibleDuplicate: 0 };

    const observations: { candidate: (typeof candidates)[number]; url: string; row: ReturnType<typeof findAuthors.all>[number] }[] = [];
    for (const candidate of candidates) {
      const url = `https://openreview.net/forum?id=${candidate.forumId}`;
      const signal = findSignal.get(url, source);
      const extra = signal && JSON.parse(String(signal.extra_json));
      if (signal?.title !== candidate.title || extra?.year !== conferenceOrcidYear ||
          extra?.paperId !== candidate.paperId || extra?.forumId !== candidate.forumId) {
        report.missingObservation++;
        continue;
      }
      const stored = findAuthors.all(url).map((row) => ({
        row, name: typeof row.name === "string" ? normalizeAuthorName(row.name) : "",
      }));
      if (candidate.roster && JSON.stringify(candidate.roster.map(normalizeAuthorName).sort()) !==
        JSON.stringify(stored.map(({ name }) => name).sort())) {
        report.missingObservation++;
        continue;
      }
      const matching = stored.filter(({ name }) => name === normalizeAuthorName(candidate.name));
      if (matching.length !== 1) {
        report.missingObservation++;
        continue;
      }
      observations.push({ candidate, url, row: matching[0].row });
    }

    const needsReview = new Set(observations
      .filter(({ candidate, row }) => row.resolution_status !== "unresolved" ||
        namesWithoutOrcid.has(normalizeAuthorName(candidate.name).toLowerCase()))
      .map(({ candidate }) => candidate.orcid));
    for (const { candidate, url, row: observation } of observations) {
      const profileUrl = `https://orcid.org/${candidate.orcid}`;
      let owner = findOwner.get("orcid", candidate.orcid)?.id;
      if (typeof owner !== "string") {
        if (!seed) {
          report.missingOwner++;
          continue;
        }
        if (needsReview.has(candidate.orcid) || !hasScoutName(candidate)) {
          report.possibleDuplicate++;
          continue;
        }
        const { id, name, status, ...profile } = personRecordSchema.parse({
          id: randomUUID(), name: candidate.name,
          links: [{ kind: "orcid", url: profileUrl, evidenceUrls: [candidate.anthologyEvidenceUrl, candidate.anthologyPaperUrl, url] }],
        });
        savePerson.run(id, name, status, JSON.stringify(profile), at, at);
        saveOrcid.run(candidate.orcid, id, candidate.anthologyEvidenceUrl);
        owner = id;
        report.peopleCreated++;
      }
      if (observation.person_id === owner) {
        report.alreadyLinked++;
        continue;
      }
      if (observation.resolution_status !== "unresolved") {
        report.conflicts++;
        continue;
      }
      const observationKey = String(observation.observation_key);
      const linked = linkAuthor.run(owner, url, observationKey);
      if (!linked.changes) throw new Error("Could not link the conference observation.");
      saveEvidence.run(url, observationKey, at, JSON.stringify({
        method: "openreview-acl-orcid",
        source,
        catalogUrl,
        ...candidate,
        openReviewProfileUrl: `https://openreview.net/profile?id=${encodeURIComponent(candidate.openReviewId)}`,
      }), profileUrl, owner);
      linkedPeople.add(owner);
      report.linked++;
    }
    return { ...report, peopleLinked: linkedPeople.size };
  });
}
