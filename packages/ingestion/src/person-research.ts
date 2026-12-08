import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { personRecordSchema, type PersonLink } from "@boldcap/domain/person";
import { exaPersonResearchSchema, type ExaPersonResearch } from "@boldcap/research/exa";
import { readRadarDatabase, writeRadarDatabase } from "./database.ts";
import { identifierOwners, identifierOwnerQuery, personIdentifierUrl, publicPersonIdentifier } from "./person-identifiers.ts";

export { personIdentifierUrl, publicPersonIdentifier } from "./person-identifiers.ts";

export class PersonResearchError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type PersonReference = { id: string; name: string };
type Research = ExaPersonResearch;
type Candidate = { name?: string; profiles: string[] };

function supportedIdentifiers(urls: string[]) {
  return urls.flatMap((url) => publicPersonIdentifier(url) ?? []);
}

function searchCandidate(db: DatabaseSync, version: number, candidate: Candidate) {
  const owners = identifierOwners(supportedIdentifiers(candidate.profiles), db.prepare(identifierOwnerQuery));
  const matches = [...owners.values()].map(({ id, name }) => ({ id, name }));
  if (matches.length > 1) return { kind: "conflict" as const, people: matches };
  const [person] = matches;
  if (person) {
    const profiles = db.prepare("SELECT kind, value FROM person_identifiers WHERE person_id = ? ORDER BY kind, value").all(person.id)
      .flatMap(({ kind, value }) => personIdentifierUrl(String(kind), String(value)) ?? []);
    return { kind: "matched" as const, person, profiles, enrichment: readPersonEnrichment(db, version, person.id) };
  }
  const namesakes = candidate.name ? db.prepare(
    "SELECT id, name FROM people WHERE name = ? COLLATE NOCASE ORDER BY id LIMIT 6",
  ).all(candidate.name).map(({ id, name }) => ({ id: String(id), name: String(name) })) : [];
  return namesakes.length ? { kind: "name-only" as const, people: namesakes } : { kind: "new" as const };
}

export function searchResearchPeople(path: string, candidate: Candidate) {
  return readRadarDatabase(path, (db, version) => searchCandidate(db, version, candidate)) ?? { kind: "new" as const };
}

export function corroboratedProfiles(research: Research): PersonLink[] {
  const anchor = research.findings.find(({ field, confidence }) => field === "identityEvidence" && confidence === "high");
  if (research.exaIdentityStatus !== "matched" || !anchor) return [];
  const citedProfiles = anchor.citations.flatMap(({ url }) => {
    const identifier = publicPersonIdentifier(url);
    const canonical = identifier && personIdentifierUrl(identifier.kind, identifier.value);
    return canonical && identifier ? [{ kind: identifier.kind, url: canonical, evidenceUrls: [url] }] : [];
  });
  const findings = research.findings.flatMap(({ field, value, citations, confidence }) => {
    const identifier = publicPersonIdentifier(value);
    const profile = field === identifier?.kind && confidence === "high" ? identifier : undefined;
    const url = profile && personIdentifierUrl(profile.kind, profile.value);
    return url && profile ? [{ kind: profile.kind, url, evidenceUrls: citations.map((source) => source.url) }] : [];
  });
  return [...new Map([...citedProfiles, ...findings].map((link) => [link.url, link])).values()];
}

function comparable(value?: string) {
  return value?.normalize("NFKC").trim().toLowerCase();
}

export function mergeEnrichedProfile(
  id: string, row: { name: unknown; summary: unknown; profile_json: unknown },
  research: Research, identifiers: PersonLink[], learnedAt: string,
) {
  const details = JSON.parse(String(row.profile_json));
  const profile = personRecordSchema.parse({ ...details, id, name: row.name, summary: row.summary || undefined });
  const find = (field: Research["findings"][number]["field"]) => {
    const findings = research.findings.filter((item) => item.field === field && item.confidence === "high");
    if (new Set(findings.map(({ value }) => comparable(value))).size !== 1) return;
    return { value: findings[0].value, evidenceUrls: [...new Set(findings.flatMap(({ citations }) => citations.map(({ url }) => url)))] };
  };
  const identity = find("identityEvidence");
  const summary = find("summary");
  const employer = find("employer");
  const title = find("jobTitle");
  const studied = find("educationInstitution");
  const founded = find("founderOrganization");
  const links = new Map<string, PersonLink>();
  for (const link of [...profile.links, ...identifiers]) {
    const identifier = publicPersonIdentifier(link.url);
    const key = (identifier && personIdentifierUrl(identifier.kind, identifier.value)) ?? link.url;
    const old = links.get(key);
    links.set(key, old ? { ...old, accountId: link.accountId ?? old.accountId, evidenceUrls: [...new Set([...old.evidenceUrls, ...link.evidenceUrls])] } : link);
  }

  const education = [...profile.education];
  if (studied && !education.some(({ institution }) => comparable(institution) === comparable(studied.value))) {
    education.push({ institution: studied.value, status: "unknown", evidenceUrls: studied.evidenceUrls, learnedAt });
  }

  const companyAffiliations = [...profile.companyAffiliations];
  if ((title || employer) && !companyAffiliations.some(({ status }) => status === "current")) {
    companyAffiliations.push({
      organizationName: employer?.value, title: title?.value, status: "current", learnedAt,
      evidenceUrls: [...new Set([...(employer?.evidenceUrls ?? []), ...(title?.evidenceUrls ?? [])])],
    });
  } else if (employer && title) {
    const index = companyAffiliations.findIndex(({ status, organizationName, title: currentTitle }) =>
      status === "current" && !currentTitle && comparable(organizationName) === comparable(employer.value));
    if (index >= 0) {
      const affiliation = companyAffiliations[index];
      companyAffiliations[index] = {
        ...affiliation, title: title.value,
        evidenceUrls: [...new Set([...affiliation.evidenceUrls, ...title.evidenceUrls])],
      };
    }
  }
  if (founded) {
    const index = companyAffiliations.findIndex(({ organizationName, title: role }) =>
      comparable(organizationName) === comparable(founded.value) && /\bfounder\b/i.test(role ?? ""));
    if (index < 0) {
      companyAffiliations.push({
        organizationName: founded.value, title: "Founder", status: "unknown", learnedAt,
        evidenceUrls: founded.evidenceUrls,
      });
    } else {
      const affiliation = companyAffiliations[index];
      companyAffiliations[index] = {
        ...affiliation, evidenceUrls: [...new Set([...affiliation.evidenceUrls, ...founded.evidenceUrls])],
      };
    }
  }

  const nextSummary = profile.summary ?? summary?.value ?? null;
  const nextJson = JSON.stringify({
    ...details,
    links: [...links.values()],
    ...(education.length ? { education } : {}),
    ...(companyAffiliations.length ? { companyAffiliations } : {}),
    summaryEvidence: profile.summaryEvidence ??
      (summary && nextSummary === summary.value ? { learnedAt, evidenceUrls: summary.evidenceUrls } : undefined),
    identityEvidence: profile.identityEvidence ?? (identity ? { description: identity.value, learnedAt, evidenceUrls: identity.evidenceUrls } : undefined),
  });
  return nextSummary !== row.summary || !isDeepStrictEqual(details, JSON.parse(nextJson))
    ? { summary: nextSummary, profileJson: nextJson } : undefined;
}

function updateEnrichedProfile(db: DatabaseSync, id: string, research: Research, identifiers: PersonLink[], learnedAt: string) {
  const row = db.prepare("SELECT name, summary, profile_json FROM people WHERE id = ?").get(id)!;
  const next = mergeEnrichedProfile(id, { name: row.name, summary: row.summary, profile_json: row.profile_json }, research, identifiers, learnedAt);
  if (next) db.prepare("UPDATE people SET summary = ?, profile_json = ?, updated_at = ? WHERE id = ?")
    .run(next.summary, next.profileJson, learnedAt, id);
}

export function saveResearchPerson(path: string, candidate: { name: string; profiles: string[] }, research: Research) {
  return writeRadarDatabase(path, (db) => {
    const owner = db.prepare(identifierOwnerQuery);
    const links = corroboratedProfiles(research).filter(({ kind, url }) => {
      if (kind !== "hugging-face") return true;
      const id = publicPersonIdentifier(url);
      return !!(id && owner.get(id.kind, id.value));
    });
    if (!links.length) return { kind: "unverified" as const };
    const profiles = links.map(({ url }) => url);
    const resolved = searchCandidate(db, 6, { ...candidate, profiles: [...candidate.profiles, ...profiles] });
    if (resolved.kind === "conflict" || resolved.kind === "name-only") return resolved;
    const verified = searchCandidate(db, 6, { profiles });
    if (resolved.kind === "matched" && verified.kind !== "matched") return { kind: "unverified" as const };

    const now = new Date().toISOString();
    const person = resolved.kind === "matched" ? resolved.person : { id: randomUUID(), name: candidate.name };
    if (resolved.kind === "new") {
      db.prepare("INSERT INTO people (id, name, status, profile_json, created_at, updated_at) VALUES (?, ?, 'new', ?, ?, ?)")
        .run(person.id, person.name, "{}", now, now);
    }
    updateEnrichedProfile(db, person.id, research, links, now);
    const insertIdentifier = db.prepare("INSERT INTO person_identifiers (kind, value, person_id, evidence_url) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING");
    for (const link of links) {
      const identifier = publicPersonIdentifier(link.url);
      if (identifier) insertIdentifier.run(identifier.kind, identifier.value, person.id, link.evidenceUrls[0] ?? link.url);
    }
    if (resolved.kind === "new" || !resolved.enrichment || (!resolved.enrichment.profileFieldsVersion && research.profileFieldsVersion)) {
      db.prepare(`
        INSERT INTO person_exa_enrichments (person_id, status, claim_id, requested_at, finished_at, result_json)
        VALUES (?, 'completed', ?, ?, ?, ?)
        ON CONFLICT (person_id) DO UPDATE SET status = 'completed', claim_id = excluded.claim_id,
          requested_at = excluded.requested_at, finished_at = excluded.finished_at, result_json = excluded.result_json
      `).run(person.id, randomUUID(), now, now, JSON.stringify(research));
    }
    return { kind: resolved.kind === "new" ? "created" as const : "matched" as const, person };
  });
}

function findPersonReference(db: DatabaseSync, id: string): PersonReference | null {
  const row = db.prepare("SELECT id, name FROM people WHERE id = ?").get(id);
  return typeof row?.id === "string" && typeof row.name === "string" ? { id: row.id, name: row.name } : null;
}

export function readPersonReference(path: string, id: string) {
  return readRadarDatabase(path, (db) => findPersonReference(db, id));
}

export function readPersonResearchContext(path: string, id: string) {
  const context = readRadarDatabase(path, (db) => {
    const person = findPersonReference(db, id);
    if (!person) return null;
    const profiles = db.prepare("SELECT kind, value FROM person_identifiers WHERE person_id = ? ORDER BY kind, value").all(id)
      .flatMap(({ kind, value }) => personIdentifierUrl(String(kind), String(value)) ?? []);
    const signals = db.prepare(`
      SELECT s.url, s.title, s.occurred_at AS occurredAt
      FROM signals s WHERE s.url IN (SELECT p.signal_url FROM signal_people p WHERE p.person_id = ?)
      ORDER BY COALESCE(s.occurred_at, s.first_seen_at) DESC, s.url LIMIT 8
    `).all(id).map(({ url, title, occurredAt }) => ({
      url: String(url), title: String(title), occurredAt: typeof occurredAt === "string" ? occurredAt : null,
    }));
    return { ...person, profiles, signals };
  });
  if (!context) throw new PersonResearchError("This Person is no longer in Radar.", 404);
  if (!context.profiles.length) throw new PersonResearchError("This Person needs a confirmed LinkedIn, GitHub, ORCID, or Hugging Face identifier.");
  return context;
}

function parseResearch(value: unknown) {
  if (typeof value !== "string") return undefined;
  const parsed = exaPersonResearchSchema.safeParse(JSON.parse(value));
  return parsed.success ? parsed.data : undefined;
}

export function readPersonEnrichment(db: DatabaseSync, version: number, id: string) {
  if (version >= 6) {
    const item = db.prepare("SELECT result_json FROM person_exa_enrichments WHERE person_id = ? AND status = 'completed'").get(id);
    const data = parseResearch(item?.result_json);
    if (data?.exaIdentityStatus === "matched") return data;
  }
  if (version >= 5) {
    const job = db.prepare("SELECT result_json FROM scout_exa_jobs WHERE job_key = ? AND status = 'completed'")
      .get(JSON.stringify(["person", id]));
    const data = parseResearch(job?.result_json);
    if (data?.exaIdentityStatus === "matched") return data;
  }
  if (version >= 3) {
    const reviewed = db.prepare(`
      SELECT result_json FROM scout_author_enrichments
      WHERE person_id = ? AND approved_profile_url IS NOT NULL
        AND json_extract(result_json, '$.exaIdentityStatus') = 'matched'
      ORDER BY researched_at DESC LIMIT 1
    `).get(id);
    const data = parseResearch(reviewed?.result_json);
    if (data?.exaIdentityStatus === "matched") return data;
  }
  return undefined;
}
