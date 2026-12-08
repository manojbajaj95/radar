import type { Person, PersonLink } from "@boldcap/domain/person";
import type { ScoutPeopleSearch } from "@boldcap/research/exa";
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
    const title = result.title?.split(/\s+[|–—-]\s+/, 1)[0];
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
