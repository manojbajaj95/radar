import { normalizeAuthorName } from "@boldcap/scout/conference-paper-candidate";
import { virtualConferenceCatalogUrl } from "@boldcap/scout/conference-papers";
import { neuripsAuthorEvidenceSchema } from "@boldcap/scout/neurips-author-identities";
import { writeRadarDatabase } from "./database.ts";

type Observation = {
  signalUrl: string;
  observationKey: string;
  name: string;
  personId?: string;
  reviewedUrl?: string;
  status: string;
};

export function linkNeuripsAuthors(path: string, input: unknown) {
  const { year, papers } = neuripsAuthorEvidenceSchema.parse(input);
  if (new Set(papers.map(({ signalUrl }) => signalUrl)).size !== papers.length ||
      papers.some(({ authors }) =>
        new Set(authors.map(({ name }) => normalizeAuthorName(name))).size !== authors.length ||
        new Set(authors.map(({ catalogId }) => catalogId)).size !== authors.length)) {
    throw new Error("NeurIPS identity evidence contains duplicate papers or authors.");
  }

  return writeRadarDatabase(path, (db) => {
    const findSignal = db.prepare("SELECT title, extra_json FROM signals WHERE url = ? AND source = 'neurips'");
    const findAuthors = db.prepare(`
      SELECT p.observation_key, p.person_id, p.resolution_status,
        json_extract(p.observed_profile_json, '$.name') AS name,
        (SELECT e.approved_profile_url FROM scout_author_enrichments e
         WHERE e.signal_url = p.signal_url AND e.observation_key = p.observation_key
           AND e.person_id = p.person_id
           AND json_extract(e.result_json, '$.reviewedLink.profileUrl') = e.approved_profile_url
         ORDER BY e.researched_at DESC LIMIT 1) AS reviewed_url
      FROM signal_people p WHERE p.signal_url = ?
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
    const report = { year, observationsMatched: 0, missingObservation: 0, anchoredAuthors: 0, conflicts: 0, linked: 0, alreadyLinked: 0 };
    const byCatalogId = new Map<number, Observation[]>();
    for (const { signalUrl, paperId, title, authors } of papers) {
      const signal = findSignal.get(signalUrl);
      const extra = signal && JSON.parse(String(signal.extra_json));
      if (signal?.title !== title || extra?.year !== year || extra?.paperId !== paperId) {
        report.missingObservation += authors.length;
        continue;
      }
      const stored = findAuthors.all(signalUrl);
      for (const { catalogId, name } of authors) {
        const normalizedName = normalizeAuthorName(name);
        const matches = stored.filter((row) => typeof row.name === "string" && normalizeAuthorName(row.name) === normalizedName);
        if (matches.length !== 1) {
          report.missingObservation++;
          continue;
        }
        const [match] = matches;
        const group = byCatalogId.get(catalogId) ?? [];
        group.push({
          signalUrl, name: normalizedName, observationKey: String(match.observation_key),
          personId: typeof match.person_id === "string" ? match.person_id : undefined,
          reviewedUrl: typeof match.reviewed_url === "string" ? match.reviewed_url : undefined,
          status: String(match.resolution_status),
        });
        byCatalogId.set(catalogId, group);
        report.observationsMatched++;
      }
    }

    const at = new Date().toISOString();
    const evidenceUrl = virtualConferenceCatalogUrl("neurips", year);
    const peopleLinked = new Set<string>();
    for (const [catalogId, group] of byCatalogId) {
      const anchor = group.find(({ personId, reviewedUrl }) => personId && reviewedUrl);
      if (!anchor?.personId || !anchor.reviewedUrl) continue;
      if (group.some(({ name, personId, status }) =>
        name !== anchor.name || (personId && personId !== anchor.personId) || status === "conflict")) {
        report.conflicts++;
        continue;
      }
      report.anchoredAuthors++;
      for (const { signalUrl, observationKey, personId, reviewedUrl } of group) {
        if (personId) {
          if (!reviewedUrl) report.alreadyLinked++;
          continue;
        }
        if (!linkAuthor.run(anchor.personId, signalUrl, observationKey).changes) {
          throw new Error("Could not link the NeurIPS observation.");
        }
        saveEvidence.run(signalUrl, observationKey, at, JSON.stringify({
          method: "neurips-catalog-author",
          year, catalogId, evidenceUrl,
          anchor: { signalUrl: anchor.signalUrl, observationKey: anchor.observationKey, profileUrl: anchor.reviewedUrl },
        }), anchor.reviewedUrl, anchor.personId);
        peopleLinked.add(anchor.personId);
        report.linked++;
      }
    }
    return { ...report, peopleLinked: peopleLinked.size };
  });
}
