import type { StatementSync } from "node:sqlite";
import type { Person, PersonLink } from "@boldcap/domain/person";

export const identifierOwnerQuery = `
  SELECT people.id, people.name, people.status
  FROM person_identifiers JOIN people ON people.id = person_identifiers.person_id
  WHERE person_identifiers.kind = ? AND person_identifiers.value = ?
`;
const githubReservedPaths = new Set([
  "about", "apps", "collections", "events", "explore", "features", "issues", "login",
  "marketplace", "notifications", "orgs", "pulls", "search", "settings", "signup", "sponsors", "topics", "trending",
]);

type Identifier = { kind: "github" | "linkedin" | "orcid"; value: string; evidenceUrl: string };

type Match = { id: string; name: string; status: string; identifiers: Identifier[] };

function profileIdentifier(link: PersonLink, signalUrl: string): Identifier | undefined {
  const url = new URL(link.url);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.replace(/\/+$/, "");
  if (url.username || url.password || url.port) return undefined;
  const evidenceUrl = link.evidenceUrls[0] ?? signalUrl;

  if (link.kind === "github" && host === "github.com" && /^\/[a-z\d](?:[a-z\d-]{0,38})$/i.test(path)) {
    const value = path.slice(1).toLowerCase();
    if (!githubReservedPaths.has(value)) return { kind: "github", value, evidenceUrl };
  }
  if (link.kind === "linkedin" && /^(?:[a-z]{2}\.)?linkedin\.com$/.test(host)) {
    const value = path.match(/^\/in\/([a-z\d_-]+)$/i)?.[1]?.toLowerCase();
    if (value) return { kind: "linkedin", value, evidenceUrl };
  }
  if (link.kind === "orcid" && host === "orcid.org") {
    const value = path.match(/^\/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])$/i)?.[1]?.toUpperCase();
    if (value) return { kind: "orcid", value, evidenceUrl };
  }
  return undefined;
}

export function publicPersonIdentifier(url: string) {
  if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return undefined;
  const links = (["github", "linkedin", "orcid"] as const).map((kind) => ({ kind, url, evidenceUrls: [url] }));
  return profileIdentifiers({ name: "Profile", links }, url)[0];
}

export function personIdentifierUrl(kind: string, value: string) {
  if (kind === "github") return `https://github.com/${value}`;
  if (kind === "linkedin") return `https://www.linkedin.com/in/${value}`;
  if (kind === "orcid") return `https://orcid.org/${value}`;
  return undefined;
}

export function profileIdentifiers(person: Person, signalUrl: string) {
  const identifiers = new Map<string, Identifier>();
  for (const link of person.links ?? []) {
    const identifier = profileIdentifier(link, signalUrl);
    if (identifier) identifiers.set(`${identifier.kind}:${identifier.value}`, identifier);
  }
  return [...identifiers.values()];
}

export function identifierOwners(identifiers: Identifier[], statement: StatementSync) {
  const matches = new Map<string, Match>();
  for (const identifier of identifiers) {
    const owner = statement.get(identifier.kind, identifier.value);
    if (typeof owner?.id === "string" && typeof owner.name === "string" && typeof owner.status === "string") {
      const match = matches.get(owner.id);
      if (match) match.identifiers.push(identifier);
      else matches.set(owner.id, { id: owner.id, name: owner.name, status: owner.status, identifiers: [identifier] });
    }
  }
  return matches;
}
