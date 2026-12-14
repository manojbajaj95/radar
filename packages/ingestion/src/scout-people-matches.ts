import type { Person, PersonLink } from "@boldcap/domain/person";
import type { ExaPersonResearch, ScoutPeopleSearch } from "@boldcap/research/exa";
import { personIdentifierUrl, profileIdentifiers, publicPersonIdentifier } from "./person-identifiers.ts";

function comparableName(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function comparableUrl(value: string) {
  const url = new URL(value);
  return `${url.host.replace(/^www\./, "")}${url.pathname.replace(/\/+$/, "")}${url.search}`;
}

export function scoutPeopleLinks(search: ScoutPeopleSearch, person: Person, signalUrl: string, duplicateName: boolean): PersonLink[] {
  const name = comparableName(person.name);
  const sourceProfiles = (person.links ?? []).filter(({ evidenceUrls }) => evidenceUrls.length).map(({ url }) => url);
  const anchors = [...sourceProfiles];
  // A work link can disambiguate a name-only byline. If Scout already has an identifier,
  // require a link back to the observed profile before adding a different identity key.
  if (!duplicateName && !profileIdentifiers(person, signalUrl).length) anchors.push(signalUrl);
  const evidenceByUrl = new Map(anchors.map((url) => [comparableUrl(url), url]));
  const candidates = new Map<string, PersonLink>();
  for (const result of search.results) {
    const title = result.title?.split(/\s+[|·–—-]\s+/, 1)[0];
    if (!title || comparableName(title) !== name) continue;
    const identifier = publicPersonIdentifier(result.url);
    if (!identifier || identifier.kind === "hugging-face") continue;
    const url = personIdentifierUrl(identifier.kind, identifier.value);
    if (!url) continue;
    const links = (result.highlights ?? []).flatMap((excerpt) => excerpt.match(/https?:\/\/[^\s<>"'()[\]]+/gi) ?? []);
    const evidence = links.flatMap((link) => {
      const candidate = link.replace(/[.,;]+$/, "");
      if (!URL.canParse(candidate) || comparableUrl(candidate) === comparableUrl(url)) return [];
      return evidenceByUrl.get(comparableUrl(candidate)) ?? [];
    });
    if (evidence.length) candidates.set(url, {
      kind: identifier.kind, url, evidenceUrls: [...new Set([result.url, ...evidence])],
    });
  }
  return candidates.size === 1 ? [...candidates.values()] : [];
}

// A source may put a login in the required name field when no display name is available.
export function hasScoutName(person: Person) {
  const name = comparableName(person.name);
  if (!/\p{L}/u.test(name) || /^(?:@|https?:\/\/|unknown$|anonymous$|unnamed$|n\/a$|\[deleted\]$)/i.test(name)) return false;
  return !person.links?.some(({ url }) => {
    const profile = new URL(url);
    const handle = profile.hostname === "news.ycombinator.com" && profile.pathname === "/user"
      ? profile.searchParams.get("id") : publicPersonIdentifier(url)?.value;
    return handle && comparableName(handle) === name;
  });
}

export function scoutDisplayName(person: Person, search?: ScoutPeopleSearch) {
  if (hasScoutName(person)) return person.name;
  if (!search) return;
  const observed = new Set(person.links?.flatMap(({ url }) => {
    const identifier = publicPersonIdentifier(url);
    return identifier ? [personIdentifierUrl(identifier.kind, identifier.value)] : [];
  }));
  const names = new Map<string, string>();
  for (const result of search.results) {
    const identifier = publicPersonIdentifier(result.url);
    if (!identifier || !observed.has(personIdentifierUrl(identifier.kind, identifier.value))) continue;
    const title = result.title?.split(/\s+[|·–—-]\s+/, 1)[0].trim();
    const github = identifier.kind === "github" && title?.match(/^([a-z\d-]+) \(([^()]+)\)$/i);
    const name = github && github[1].toLowerCase() === identifier.value ? github[2] : title;
    if (!name || !/^[\p{L}\p{M}.'’ -]+$/u.test(name) || !name.includes(" ")) continue;
    if (/\b(?:github|linkedin|orcid|profile|hugging face|sign in)\b/i.test(name)) continue;
    if (hasScoutName({ ...person, name })) names.set(comparableName(name), name);
  }
  if (names.size === 1) return names.values().next().value;
}

// A profile mentioned in a citation can belong to a collaborator. Require a
// high-confidence field for this person and a citation to the same account.
export function scoutResearchLinks(research: ExaPersonResearch): PersonLink[] {
  if (!confidentScoutIdentity(research)) return [];
  const links: PersonLink[] = [];
  for (const finding of research.findings) {
    const id = publicPersonIdentifier(finding.value);
    if (!id || finding.field !== id.kind || finding.confidence !== "high") continue;
    const url = personIdentifierUrl(id.kind, id.value);
    if (!url) continue;
    const evidence = research.findings.filter(item => item.confidence === "high")
      .flatMap(item => item.citations).filter(citation => {
        const cited = publicPersonIdentifier(citation.url);
        return cited?.kind === id.kind && cited.value === id.value;
      });
    if (evidence.length) links.push({
      kind: id.kind, url, evidenceUrls: [...new Set([...finding.citations, ...evidence].map(citation => citation.url))],
    });
  }
  return links;
}

export function confidentScoutIdentity(research: ExaPersonResearch) {
  return research.exaIdentityStatus === "matched" && research.findings.some(finding =>
    finding.field === "identityEvidence" && finding.confidence === "high" && finding.citations.length > 0);
}

export function contributorName(person: Person, research: ExaPersonResearch) {
  if (hasScoutName(person) || !confidentScoutIdentity(research)) return;
  const accounts = new Set(person.links?.filter(link => link.kind === "github")
    .map(link => publicPersonIdentifier(link.url)?.value));
  const names = new Set(research.findings.filter(finding =>
    finding.field === "displayName" && finding.confidence === "high" && finding.citations.some(({ url }) => {
      const id = publicPersonIdentifier(url);
      return id?.kind === "github" && accounts.has(id.value);
    })).map(finding => finding.value));
  if (names.size === 1) return names.values().next().value;
}
