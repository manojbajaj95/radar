import { createHash } from 'node:crypto';
import { open, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { csvRows, isSuccessfulCompanyListing, multiFeed, output, portfolioListingId, replaceFile, toCsv, unique } from './startup-experiment.ts';

type PublicFounder = {
  name: string;
  role?: string;
  bio?: string;
  linkedin?: string;
  twitter?: string;
  github?: string;
  website?: string;
  active?: boolean;
};

type PortfolioRow = { id: string; source: string; sourceUrl?: string; founders?: PublicFounder[] };
type CompanyListing = {
  id: string;
  source: string;
  sourceUrl: string;
  founders?: string[];
  unicorn?: boolean;
  status?: string;
};
type CompanyCatalog = { listings: CompanyListing[]; companyIds: Record<string, string> };
type Mention = {
  id: string;
  listingId: string;
  source: string;
  sourceUrl: string;
  name: string;
  linkedin: string;
  x: string;
  github: string;
  website: string;
  bio: string;
  role: string;
  active?: boolean;
  firstImportedOn: string;
};

type FounderCatalog = { mentions: Mention[]; founderIds: Record<string, string> };
type Profile = 'linkedin' | 'x';
type Group = { mentions: Mention[] };
type MeetingLabel = 'true' | 'false';

const profiles: Profile[] = ['linkedin', 'x'];
const importDate = new Date().toISOString().slice(0, 10);
const founderColumns = [
  'founder_id', 'founder_name', 'name_variants', 'linkedin_urls', 'x_urls', 'github_urls',
  'website_urls', 'public_bios', 'identity_status', 'linked_company_count', 'first_startup_status',
  'first_startup_company_id', 'first_imported_on', 'sources', 'source_urls', 'worth_meeting',
];
const ventureColumns = [
  'founder_id', 'company_id', 'founder_names_as_reported', 'roles_as_reported',
  'affiliation_status_as_reported', 'first_startup_status', 'first_imported_on', 'sources', 'source_record_ids', 'source_urls',
];

function normalizedName(name: string) {
  return name.normalize('NFKD').toLowerCase().replace(/\p{Mark}/gu, '')
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
}

function publicUrl(input?: string) {
  try {
    const url = new URL(input?.trim() ?? '');
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) return undefined;
    url.search = '';
    url.hash = '';
    return url;
  } catch {
    return undefined;
  }
}

function profileUrl(profile: Profile | 'github', value?: string) {
  const url = publicUrl(value);
  if (!url) return '';
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');
  if (profile === 'linkedin' && /(^|\.)linkedin\.com$/.test(host) && /^\/in\/[\p{Letter}\d%][^/]*$/iu.test(path)) {
    return `https://www.linkedin.com${path.toLowerCase()}`;
  }
  if (profile === 'x' && /(^|\.)(?:x|twitter)\.com$/.test(host) && /^\/[a-z0-9_]{1,15}$/i.test(path) &&
      !/^\/(?:home|search|explore|share|intent|settings|messages|notifications|compose|login|signup)$/i.test(path)) {
    return `https://x.com${path.toLowerCase()}`;
  }
  if (profile === 'github' && host === 'github.com' && /^\/[a-z\d-]+$/i.test(path)) {
    return `https://github.com${path.toLowerCase()}`;
  }
  return '';
}

function makeMention(listing: CompanyListing, founder: PublicFounder, sourceUrl: string): Mention {
  const name = founder.name.trim();
  const linkedin = profileUrl('linkedin', founder.linkedin);
  const x = profileUrl('x', founder.twitter);
  const github = profileUrl('github', founder.github) || profileUrl('github', founder.linkedin);
  const id = JSON.stringify([listing.id, name, linkedin, x, github]);
  return {
    id, listingId: listing.id, source: listing.source, sourceUrl, name, linkedin, x, github,
    website: publicUrl(founder.website)?.href ?? '', bio: founder.bio?.trim() ?? '',
    role: founder.role?.trim() ?? '', active: founder.active, firstImportedOn: importDate,
  };
}

async function fetchMentions(companyCatalog: CompanyCatalog) {
  const response = await fetch(multiFeed, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Public portfolio feed returned HTTP ${response.status}`);
  const rows = await response.json() as PortfolioRow[];
  const byListingId = new Map(companyCatalog.listings.map(listing => [listing.id, listing]));
  const mentions: Mention[] = [];
  const namesInFeed = new Set<string>();
  const missing = new Set<string>();
  let feedCount = 0;
  for (const row of rows) {
    const listingId = portfolioListingId(row.source, row.id);
    const listing = byListingId.get(listingId);
    for (const founder of row.founders ?? []) {
      if (!founder.name?.trim()) continue;
      feedCount++;
      if (!listing || !Object.hasOwn(companyCatalog.companyIds, listingId)) {
        missing.add(listingId);
        continue;
      }
      namesInFeed.add(JSON.stringify([listingId, normalizedName(founder.name)]));
      mentions.push(makeMention(listing, founder, row.sourceUrl || listing.sourceUrl));
    }
  }
  if (missing.size) {
    throw new Error(`${missing.size} portfolio listings are missing from the company catalog. Run yarn node scripts/collect-startups.ts first.`);
  }
  if (!feedCount) throw new Error('The public feed returned no named founders');
  for (const listing of companyCatalog.listings) {
    for (const name of listing.founders ?? []) {
      if (!name.trim() || namesInFeed.has(JSON.stringify([listing.id, normalizedName(name)]))) continue;
      mentions.push(makeMention(listing, { name }, listing.sourceUrl));
    }
  }
  return { mentions, feedCount };
}

function addToBucket<Key, Value>(index: Map<Key, Value[]>, key: Key, value: Value) {
  const bucket = index.get(key);
  if (bucket) bucket.push(value);
  else index.set(key, [value]);
}

function resolveFounders(mentions: Mention[], companyIds: Record<string, string>) {
  const owner = new Map(mentions.map(mention => [mention, { mentions: [mention] }]));
  const identityConflicts = new Set<Mention>();
  function joinMentions(bucket: Mention[]) {
    const groups = [...new Set(bucket.map(mention => owner.get(mention)!))];
    if (groups.length < 2) return;
    const all = groups.flatMap(group => group.mentions);
    if (profiles.some(profile => unique(all.map(mention => mention[profile])).length > 1)) {
      for (const mention of all) identityConflicts.add(mention);
      return;
    }
    const combined = { mentions: all };
    for (const mention of all) owner.set(mention, combined);
  }

  for (const profile of profiles) {
    const byProfile = new Map<string, Mention[]>();
    for (const mention of mentions) {
      if (mention[profile]) addToBucket(byProfile, mention[profile], mention);
    }
    for (const bucket of byProfile.values()) {
      const names = new Set(bucket.map(mention => normalizedName(mention.name)));
      if (names.size > 1) {
        for (const mention of bucket) identityConflicts.add(mention);
      } else if (!names.has('')) joinMentions(bucket);
    }
  }

  const byVentureAndName = new Map<string, Mention[]>();
  for (const mention of mentions) {
    const name = normalizedName(mention.name);
    if (!name) continue;
    const companyId = companyIds[mention.listingId];
    addToBucket(byVentureAndName, JSON.stringify([companyId, name]), mention);
  }
  for (const bucket of byVentureAndName.values()) joinMentions(bucket);

  return { groups: [...new Set(owner.values())], identityConflicts };
}

function assignFounderId(
  group: Group,
  previous: Record<string, string>,
  used: Set<string>,
  labels: Map<string, MeetingLabel>,
) {
  const availableIds = unique(group.mentions.map(mention => previous[mention.id])).filter(id => !used.has(id));
  const oldId = availableIds.find(id => labels.has(id)) ?? availableIds[0];
  if (oldId) return oldId;
  const seed = group.mentions[0].id;
  let nonce = 0;
  let id: string;
  do {
    id = `founder_${createHash('sha256').update(JSON.stringify([seed, nonce++])).digest('hex').slice(0, 24)}`;
  } while (used.has(id));
  return id;
}

async function readMeetingLabels(path: string) {
  const labels = new Map<string, MeetingLabel>();
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return labels;
  }
  const rows = csvRows(text);
  const header = rows.next().value as string[] | undefined;
  const labelColumn = header?.indexOf('worth_meeting') ?? -1;
  if (labelColumn < 0) return labels;
  const idColumn = header!.indexOf('founder_id');
  if (idColumn < 0) throw new Error('Missing founder_id column in founders.csv');
  for (const row of rows) {
    if (row.length !== header!.length) throw new Error('Unexpected column count in founders.csv');
    const label = row[labelColumn].trim().toLowerCase();
    if (!label) continue;
    const founderId = row[idColumn];
    if (!founderId || labels.has(founderId) || (label !== 'true' && label !== 'false')) {
      throw new Error('Use a single true or false label per founder in founders.csv');
    }
    labels.set(founderId, label);
  }
  return labels;
}

function joined(items: Array<string | undefined>) {
  return unique(items).sort().join(' | ');
}

function sourceUrls(mentions: Mention[]) {
  return joined([...mentions.map(mention => mention.sourceUrl), multiFeed]);
}

function firstImportedOn(mentions: Mention[]) {
  return unique(mentions.map(mention => mention.firstImportedOn)).sort()[0] ?? '';
}

async function previousCatalog(path: string): Promise<FounderCatalog> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as FounderCatalog;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return { mentions: [], founderIds: {} };
  }
}

const [option, labelFounderId, labelValue, ...extra] = process.argv.slice(2);
if (option && (option !== '--worth-meeting' || !labelFounderId || !['true', 'false'].includes(labelValue) || extra.length)) {
  throw new Error('Usage: node scripts/collect-founders.ts [--worth-meeting founder_id true|false]');
}

const lockPath = join(output, 'import.lock');
const lock = await open(lockPath, 'wx');
try {
  const companies = JSON.parse(await readFile(join(output, 'sources.json'), 'utf8')) as CompanyCatalog;
  const successfulCompanies = new Set(companies.listings.filter(isSuccessfulCompanyListing)
    .map(listing => companies.companyIds[listing.id]));
  const statePath = join(output, 'founder-sources.json');
  const foundersPath = join(output, 'founders.csv');
  const prior = await previousCatalog(statePath);
  const labels = await readMeetingLabels(foundersPath);
  if (option) labels.set(labelFounderId, labelValue as MeetingLabel);
  const { mentions: incoming, feedCount } = await fetchMentions(companies);
  const cache = new Map(prior.mentions.map(mention => [mention.id, mention]));
  for (const mention of incoming) {
    const old = cache.get(mention.id);
    cache.set(mention.id, old ? {
      ...mention, bio: mention.bio || old.bio, role: mention.role || old.role,
      website: mention.website || old.website, active: mention.active ?? old.active,
      firstImportedOn: old.firstImportedOn || mention.firstImportedOn,
    } : mention);
  }
  const mentions = [...cache.values()].sort((left, right) => left.id.localeCompare(right.id));
  if (mentions.some(mention => !Object.hasOwn(companies.companyIds, mention.listingId))) {
    throw new Error('At least one retained founder record no longer maps to a company listing');
  }
  const { groups, identityConflicts } = resolveFounders(mentions, companies.companyIds);
  const used = new Set<string>();
  const founderIds: Record<string, string> = {};
  const founderRows: string[][] = [];
  const ventureRows: string[][] = [];
  for (const group of groups) {
    group.mentions.sort((left, right) => left.id.localeCompare(right.id));
    const founderId = assignFounderId(group, prior.founderIds, used, labels);
    used.add(founderId);
    const ventures = new Map<string, Mention[]>();
    for (const mention of group.mentions) {
      founderIds[mention.id] = founderId;
      addToBucket(ventures, companies.companyIds[mention.listingId], mention);
    }
    const linkedin = group.mentions.map(mention => mention.linkedin);
    const x = group.mentions.map(mention => mention.x);
    const hasConflictingProfile = group.mentions.some(mention => identityConflicts.has(mention));
    const name = group.mentions.find(mention => mention.linkedin || mention.x)?.name ?? group.mentions[0].name;
    const identityStatus = hasConflictingProfile ? 'profile_conflict' :
      ventures.size > 1 ? 'profile_matched_across_company_records' :
      [...linkedin, ...x].some(Boolean) ? 'profile_listed' : 'name_only';
    const worthMeeting = [...ventures.keys()].some(id => successfulCompanies.has(id))
      ? 'true' : labels.get(founderId) ?? '';
    founderRows.push([
      founderId, name, joined(group.mentions.map(mention => mention.name)), joined(linkedin), joined(x),
      joined(group.mentions.map(mention => mention.github)), joined(group.mentions.map(mention => mention.website)),
      joined(group.mentions.map(mention => mention.bio)), identityStatus, String(ventures.size),
      'unknown', '', firstImportedOn(group.mentions), joined(group.mentions.map(mention => mention.source)), sourceUrls(group.mentions),
      worthMeeting,
    ]);
    for (const [companyId, credits] of ventures) {
      ventureRows.push([
        founderId, companyId, joined(credits.map(credit => credit.name)), joined(credits.map(credit => credit.role)),
        joined(credits.map(credit => credit.active === undefined ? undefined : credit.active ? 'active' : 'former')),
        'unknown', firstImportedOn(credits), joined(credits.map(credit => credit.source)), joined(credits.map(credit => credit.listingId)),
        sourceUrls(credits),
      ]);
    }
  }
  founderRows.sort((left, right) => left[0].localeCompare(right[0]));
  ventureRows.sort((left, right) => left[0].localeCompare(right[0]) || left[1].localeCompare(right[1]));
  if ([...labels.keys()].some(id => !used.has(id))) {
    throw new Error('A worth_meeting label has no matching founder after identity resolution');
  }
  await replaceFile(foundersPath, toCsv([founderColumns, ...founderRows]));
  await replaceFile(join(output, 'founder_ventures.csv'), toCsv([ventureColumns, ...ventureRows]));
  await replaceFile(statePath, JSON.stringify({ mentions, founderIds }) + '\n');
  console.log(`Imported ${feedCount.toLocaleString()} named founder mentions from the public feed.`);
  console.log(`Saved ${founderRows.length.toLocaleString()} founder records and ${ventureRows.length.toLocaleString()} venture links in ${output}.`);
} finally {
  await lock.close();
  await rm(lockPath);
}
