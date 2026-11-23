import { isIP } from "node:net";

import type { CompanyCandidate, FounderProfile, FounderSubject } from "@/lib/review";
import { RequestError } from "./request.ts";
import { twenty } from "./twenty-cli.ts";

type Link = { primaryLinkUrl: string | null; secondaryLinks?: { url: string }[] | null };
export type CrmPerson = {
  id: string;
  updatedAt: string;
  name: { firstName: string; lastName: string };
  jobTitle: string | null;
  companyId: string | null;
  company: CrmCompany | null;
  linkedinLink: Link | null;
  githubLink?: Link | null;
  xLink?: Link | null;
  personalWebsite?: Link | null;
  investmentStatus?: string;
};
export type CrmCompany = { id: string; name: string; updatedAt: string; domainName: Link | null; linkedinLink: Link | null };
type Connection<T> = { edges: { node: T }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
type RecordRef = { id: string };
type CrmNote = RecordRef & { bodyV2: { markdown: string | null } | null };
export type CrmPersonNote = CrmNote & { title: string };

const link = "{ primaryLinkUrl secondaryLinks { url } }";
const companyFields = `id updatedAt name domainName ${link} linkedinLink ${link}`;
const personFields = `id updatedAt name { firstName lastName } jobTitle companyId company { ${companyFields} } linkedinLink ${link}`;
const scoutLinks = ["githubLink", "xLink", "personalWebsite"] as const;
type NamedField = { name: string };
type ScoutPersonAccess = { read: Set<string>; create: Set<string>; update: Set<string>; filter: Set<string> };
let scoutPersonAccess: Promise<ScoutPersonAccess> | undefined;

export function getScoutPersonAccess() {
  scoutPersonAccess ??= twenty<{
    read: { fields: NamedField[] } | null;
    create: { inputFields: NamedField[] } | null;
    update: { inputFields: NamedField[] } | null;
    filter: { inputFields: NamedField[] } | null;
  }>(`query ScoutPersonSchema {
    read: __type(name: "Person") { fields { name } }
    create: __type(name: "PersonCreateInput") { inputFields { name } }
    update: __type(name: "PersonUpdateInput") { inputFields { name } }
    filter: __type(name: "PersonFilterInput") { inputFields { name } }
  }`).then(({ read, create, update, filter }) => {
    if (!read || !create || !update || !filter) throw new RequestError("Could not verify the Twenty Person schema.", 502);
    const names = (fields: NamedField[]) => new Set(fields.map(({ name }) => name));
    return { read: names(read.fields), create: names(create.inputFields), update: names(update.inputFields), filter: names(filter.inputFields) };
  });
  return scoutPersonAccess;
}

async function scoutPersonFields() {
  const { read } = await getScoutPersonAccess();
  const extra = scoutLinks.filter((field) => read.has(field)).map((field) => `${field} ${link}`);
  if (read.has("investmentStatus")) extra.push("investmentStatus");
  return [personFields, ...extra].join(" ");
}
const entities = {
  person: { plural: "people", type: "Person", fields: personFields },
  company: { plural: "companies", type: "Company", fields: companyFields },
  note: { plural: "notes", type: "Note", fields: "id bodyV2 { markdown }" },
  noteTarget: { plural: "noteTargets", type: "NoteTarget", fields: "id" },
} as const;

type Entity = keyof typeof entities;
type Records = { person: CrmPerson; company: CrmCompany; note: CrmNote; noteTarget: RecordRef };

export async function getRecord<K extends Entity>(kind: K, id: string, scout = false): Promise<Records[K] | null> {
  const { plural, type, fields } = entities[kind];
  const selection = scout && kind === "person" ? await scoutPersonFields() : fields;
  // Twenty's singular resolver returns a GraphQL error for an unused ID.
  const { records } = await twenty<{ records: Pick<Connection<Records[K]>, "edges"> }>(
    `query Find${type}ById($id: UUID!) {
      records: ${plural}(first: 1, filter: { id: { eq: $id } }) { edges { node { ${selection} } } }
    }`,
    { id },
  );
  return records.edges[0]?.node ?? null;
}

export async function ensureRecord<K extends Entity>(kind: K, id: string, fields: Record<string, unknown>) {
  if (await getRecord(kind, id)) return;
  try {
    const result = await twenty<{ record: RecordRef }>(
      `mutation Create($data: ${entities[kind].type}CreateInput!) {
        record: create${entities[kind].type}(data: $data) { id }
      }`, { data: { ...fields, id } },
    );
    if (result.record.id !== id) throw new RequestError("Twenty returned an unexpected record ID.", 502);
  } catch (error) {
    if (!await getRecord(kind, id)) throw error;
  }
}

export async function updateRecord(kind: "person" | "company", id: string, updatedAt: string, data: Record<string, unknown>) {
  const { type, plural } = entities[kind];
  const operation = plural[0].toUpperCase() + plural.slice(1);
  const result = await twenty<{ records: RecordRef[] }>(
    `mutation Update($data: ${type}UpdateInput!, $filter: ${type}FilterInput!) {
      records: update${operation}(data: $data, filter: $filter) { id }
    }`, { data, filter: { and: [{ id: { eq: id } }, { updatedAt: { eq: updatedAt } }] } },
  );
  return result.records.length === 1;
}

async function listRecords<K extends "person" | "company">(kind: K, first: number, after?: string, filter?: object, scout = false) {
  const { plural, type, fields } = entities[kind];
  const selection = scout && kind === "person" ? await scoutPersonFields() : fields;
  const { records } = await twenty<{ records: Connection<Records[K]> }>(
    `query List${type}($first: Int!, $after: String, $filter: ${type}FilterInput) {
      records: ${plural}(first: $first, after: $after, filter: $filter, orderBy: [{ id: AscNullsLast }]) {
        edges { node { ${selection} } }
        pageInfo { hasNextPage endCursor }
      }
    }`, { first, after, filter },
  );
  return { items: records.edges.map(({ node }) => node), nextCursor: records.pageInfo.hasNextPage ? records.pageInfo.endCursor : null };
}

async function find<K extends "person" | "company">(kind: K, filter: object, scout = false) {
  const { items, nextCursor } = await listRecords(kind, 15, undefined, filter, scout);
  if (nextCursor) throw new RequestError("Too many CRM matches. Add a public profile or a more specific name.");
  return items;
}

export function listPeople(limit: number, cursor?: string) {
  return listRecords("person", limit, cursor);
}

export function searchPeople(query: string, limit: number, cursor?: string) {
  if (/^(?:https?:\/\/|(?:[\w-]+\.)*linkedin\.com\/)/i.test(query)) {
    const url = publicUrl(query.includes("://") ? query : `https://${query}`);
    if (!url || !/(^|\.)linkedin\.com$/i.test(new URL(url).hostname)) {
      throw new RequestError("Search by name or enter a LinkedIn profile URL.");
    }
    return listRecords("person", limit, cursor, { linkedinLink: { primaryLinkUrl: { in: urlOptions(url) } } });
  }
  const tokens = query.split(/\s+/).map(exact);
  return listRecords("person", limit, cursor, { and: tokens.map((token) => ({
    or: [
      { name: { firstName: { ilike: `%${token}%` } } },
      { name: { lastName: { ilike: `%${token}%` } } },
    ],
  })) });
}

export async function listPersonNotes(id: string) {
  const { records } = await twenty<{ records: Pick<Connection<{ note: CrmPersonNote | null }>, "edges"> }>(
    `query ReadPersonNotes($id: UUID!) {
      records: noteTargets(first: 20, filter: { targetPersonId: { eq: $id } }, orderBy: [{ createdAt: DescNullsLast }, { id: AscNullsLast }]) {
        edges { node { note { id title bodyV2 { markdown } } } }
      }
    }`, { id },
  );
  return records.edges.flatMap(({ node }) => node.note ? [node.note] : []);
}

export function splitName(name: string) {
  const [firstName, ...lastName] = name.trim().split(/\s+/);
  return { firstName, lastName: lastName.join(" ") };
}

export function nameOf(person: CrmPerson) {
  return [person.name.firstName, person.name.lastName].filter(Boolean).join(" ");
}

export function publicUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      !url.hostname.includes(".") || isIP(url.hostname) || /\.(local|internal|localhost)$/.test(url.hostname)) return null;
    url.hash = "";
    url.search = "";
    return url.href;
  } catch {
    return null;
  }
}

export function domainOf(value: string | null | undefined) {
  const url = publicUrl(value);
  return url ? new URL(url).hostname.replace(/^www\./, "").toLowerCase() : null;
}

export function linkValue(value: Link | null | undefined) {
  return value?.primaryLinkUrl?.trim() || value?.secondaryLinks?.find(({ url }) => url?.trim())?.url || "";
}

function exact(value: string) {
  return value.replace(/[\\%_]/g, "\\$&");
}

function urlOptions(url: string) {
  const parsed = new URL(url);
  const bareHost = parsed.hostname.replace(/^(?:www\.|[a-z]{2}\.(?=linkedin\.com$))/, "");
  const path = parsed.pathname.replace(/\/$/, "");
  return [...new Set(["https", "http"].flatMap((scheme) => [bareHost, `www.${bareHost}`].flatMap((host) =>
    [`${scheme}://${host}${path}`, `${scheme}://${host}${path}/`]
  )))];
}

export function profileIdentity({ personalDetails, companyDetails }: FounderProfile) {
  const founder: FounderSubject = { name: personalDetails.name.value, linkedInUrl: personalDetails.linkedInUrl?.value ?? null };
  return {
    founder,
    company: companyDetails && {
      name: companyDetails.name.value,
      website: companyDetails.websiteUrl?.value ?? null,
      sourceId: companyDetails.websiteUrl?.sourceIds[0] ?? null,
    },
  };
}

export async function findPeople(founder: FounderSubject, scout = false) {
  const names = [...new Set([founder.name, ...(scout && founder.publishedName ? [founder.publishedName] : [])])].map((name) => {
    const { firstName, lastName } = splitName(name);
    return { name: { firstName: { ilike: exact(firstName) }, lastName: { ilike: exact(lastName) } } };
  });
  const access = scout ? await getScoutPersonAccess() : undefined;
  const links = Object.entries({
    linkedinLink: founder.linkedInUrl,
    ...(scout && { githubLink: founder.githubUrl, xLink: founder.xUrl, personalWebsite: founder.websiteUrl }),
  }).flatMap(([field, value]) => {
    if (access && !access.filter.has(field)) return [];
    const url = publicUrl(value);
    if (!url) return [];
    const values = urlOptions(url);
    if (field === "xLink") {
      const alternate = new URL(url);
      alternate.hostname = /(^|\.)x\.com$/.test(alternate.hostname) ? "twitter.com" : "x.com";
      values.push(...urlOptions(alternate.href));
    }
    return [{ [field]: { primaryLinkUrl: { in: [...new Set(values)] } } }];
  });
  return find("person", { or: [...names, ...links] }, scout);
}

export async function findCompanies(company: CompanyCandidate) {
  const name = { name: { ilike: exact(company.name) } };
  const domain = domainOf(company.website);
  const links = domain ? [{ domainName: { primaryLinkUrl: { in: [...urlOptions(`https://${domain}`), domain, `www.${domain}`] } } }] : [];
  return find("company", { or: [name, ...links] });
}
