import { mkdir, open, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { isSuccessfulCompanyListing, multiFeed, output, portfolioListingId, replaceFile, toCsv, unique } from './startup-experiment.ts';

type Listing = {
  id: string;
  source: string;
  name: string;
  sourceUrl: string;
  website?: string;
  location?: string;
  country?: string;
  cohort?: string;
  tags?: string[];
  founders?: string[];
  aliases?: string[];
  status?: string;
  unicorn?: boolean;
  unicornDate?: string;
  evidenceUrls?: string[];
};

type Catalog = { listings: Listing[]; companyIds: Record<string, string> };
type Collector = { name: string; load: () => Promise<Listing[]> };
type PortfolioRow = {
  id: string;
  source: string;
  name: string;
  website?: string;
  sourceUrl?: string;
  location?: string;
  country?: string;
  program?: string;
  year?: number | '';
  tags?: string[];
  founders?: Array<{ name: string }>;
  formerNames?: string[];
  status?: string;
  isUnicorn?: boolean;
};

const ycFeed = 'https://yc-oss.github.io/api/companies/all.json';
const iimaPortfolio = 'https://iimaventures.com/portfolio/';
const neoCatalog = 'https://startups.fru.dev/programs/neo';
const accelPortfolio = 'https://www.accel.com/companies';
const unicornList = 'https://www.cbinsights.com/research-unicorn-companies/';
const portfolioUrls: Record<string, string> = {
  yc: 'https://www.ycombinator.com/companies',
  antler: 'https://www.antler.co/portfolio',
  techstars: 'https://www.techstars.com/portfolio',
  '500': 'https://500.co/companies',
  plugandplay: 'https://www.plugandplaytechcenter.com/startups',
  ef: 'https://www.joinef.com/portfolio/',
  alchemist: 'https://www.alchemistaccelerator.com/portfolio',
};
const urlPattern = /https?:\/\//i;

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
  return response;
}

function cleanHtml(value: string) {
  const named: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return value.replace(/<[^>]+>/g, '').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code: string) => {
    if (!code.startsWith('#')) return named[code] ?? entity;
    const hex = code[1] === 'x';
    const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
    return point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  }).trim();
}

function websiteIdentity(value?: string) {
  if (!value) return '';
  try {
    const url = new URL(urlPattern.test(value) ? value : `https://${value}`);
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    const host = url.hostname.replace(/^www\./, '');
    if (!host.includes('.') || /(^|\.)(linkedin\.com|facebook\.com|crunchbase\.com|x\.com|twitter\.com|linktr\.ee|instagram\.com|medium\.com|github\.com|notion\.site|ycombinator\.com|google\.com|apple\.com|youtube\.com|youtu\.be)$/.test(host)) return '';
    return host;
  } catch {
    return '';
  }
}

function nameKey(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{Mark}/gu, '')
    .replace(/\b(?:pvt\.?\s+ltd|private limited|incorporated|inc|llc|ltd)\.?$/i, '')
    .replace(/[^\p{Letter}\p{Number}]/gu, '');
}

function listedCountry(value?: string) {
  if (/^(United States(?: of America)?|USA|US)$/i.test(value ?? '')) return 'United States';
  return value ?? '';
}

async function collectYc(): Promise<Listing[]> {
  const rows = await (await request(ycFeed)).json() as Array<{
    slug: string; name: string; website?: string; url: string; all_locations?: string;
    regions?: string[]; batch?: string; tags?: string[]; industries?: string[];
    former_names?: string[]; status?: string;
  }>;
  return rows.map(row => ({
    id: `yc:${row.slug}`,
    source: 'yc',
    name: row.name,
    website: row.website,
    sourceUrl: row.url,
    location: row.all_locations,
    country: row.regions?.map(listedCountry).find(region => ['India', 'United States'].includes(region)),
    cohort: row.batch,
    tags: [...new Set([...(row.tags ?? []), ...(row.industries ?? [])])],
    aliases: row.former_names,
    status: row.status?.toLowerCase(),
  }));
}

async function collectMultiple(): Promise<Listing[]> {
  const rows = await (await request(multiFeed)).json() as PortfolioRow[];
  return rows.map(row => ({
    id: portfolioListingId(row.source, row.id),
    source: row.source,
    name: row.name,
    website: row.website,
    sourceUrl: row.sourceUrl || portfolioUrls[row.source] || multiFeed,
    location: row.location,
    country: listedCountry(row.country),
    cohort: row.program || String(row.year || ''),
    tags: row.tags,
    founders: row.founders?.map(founder => founder.name),
    aliases: row.formerNames,
    status: row.status,
    unicorn: row.isUnicorn === true,
  }));
}

async function collectIima(): Promise<Listing[]> {
  const html = await (await request(iimaPortfolio)).text();
  const cards = html.matchAll(/<a href="([^"]*)" class="pih[^"]*"[^>]*>\s*<img src="([^"]*)"[^>]*alt="([^"]*)"/g);
  return Array.from(cards).flatMap(([, link, image, tag]) => {
    const website = cleanHtml(link);
    const domain = websiteIdentity(website);
    const imageLabel = image.split('/').at(-1)?.replace(/\.[^.]+$/, '') ?? '';
    if (!domain && !imageLabel) return [];
    const name = domain ? domain.split('.')[0].replace(/-/g, ' ') : imageLabel.replace(/[-_]/g, ' ');
    return [{
      id: `iima:${domain || imageLabel}`,
      source: 'iima',
      name,
      website: domain ? website : undefined,
      sourceUrl: iimaPortfolio,
      tags: [cleanHtml(tag)],
    }];
  });
}

function embeddedData(html: string) {
  const chunks = html.matchAll(/<script[^>]*>self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)<\/script>/g);
  return Array.from(chunks, ([, value]) => JSON.parse(value) as string).join('');
}

function jsonObjectAt(data: string, start: number) {
  const tokens = /"(?:[^"\\]|\\.)*"|[{}]/g;
  tokens.lastIndex = start;
  let depth = 0;
  for (let token = tokens.exec(data); token; token = tokens.exec(data)) {
    if (token[0] === '{') depth++;
    if (token[0] === '}' && --depth === 0) return data.slice(start, tokens.lastIndex);
  }
  throw new Error('Incomplete embedded company record');
}

async function collectAccel(): Promise<Listing[]> {
  const [html, sitemap] = await Promise.all([
    request(accelPortfolio).then(response => response.text()),
    request('https://www.accel.com/sitemap.xml').then(response => response.text()),
  ]);
  const details = new Map<string, { name: string; website?: string }>();
  const data = embeddedData(html);
  for (const match of data.matchAll(/\{"_createdAt":"[^"]+","_id":"company-[^"]+"/g)) {
    const row = JSON.parse(jsonObjectAt(data, match.index)) as {
      name?: string; websiteUrl?: string; slug?: { current: string };
    };
    if (row.name && row.slug?.current) details.set(row.slug.current, { name: row.name, website: row.websiteUrl });
  }
  return Array.from(sitemap.matchAll(/<loc>https:\/\/(?:www\.)?accel\.com\/companies\/([^/<]+)<\/loc>/g), ([, slug]) => ({
    id: `accel:${slug}`,
    source: 'accel',
    name: details.get(slug)?.name ?? decodeURIComponent(slug).replace(/-/g, ' '),
    website: details.get(slug)?.website,
    sourceUrl: `${accelPortfolio}/${slug}`,
  }));
}

async function collectNeo(): Promise<Listing[]> {
  const html = await (await request(neoCatalog)).text();
  const page = html.match(/<script type="application\/json" id="__page">([^]*?)<\/script>/);
  if (!page) throw new Error('Neo portfolio index data was unavailable');
  const { data } = JSON.parse(page[1]) as { data: { list: Array<{
    slug: string; name: string; domain: string; hq?: string; cohort?: string;
    programs: string[]; isAi?: boolean;
  }> } };
  return data.list.filter(row => row.programs.includes('neo')).map(row => ({
    id: `neo:${row.slug}`, source: 'neo', name: row.name,
    website: row.domain ? `https://${row.domain}` : undefined,
    sourceUrl: `https://startups.fru.dev/companies/${row.slug}`,
    location: row.hq, cohort: row.cohort, tags: row.isAi ? ['AI'] : undefined,
  }));
}

async function collectUnicorns(): Promise<Listing[]> {
  const html = await (await request(unicornList)).text();
  const rows = html.matchAll(/<tr>\s*<td><a href="(https:\/\/www\.cbinsights\.com\/company\/[^"]+)">([^<]+)<\/a><\/td>\s*<td[^>]*>[^<]*<\/td>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>([^<]*)<\/td>/g);
  return Array.from(rows, ([, url, name, date, country, city]) => ({
    id: `cbinsights:${new URL(url).pathname.split('/').at(-1)}`,
    source: 'cbinsights',
    name: cleanHtml(name),
    sourceUrl: url,
    country: listedCountry(cleanHtml(country)),
    location: cleanHtml(city),
    unicorn: true,
    unicornDate: cleanHtml(date),
  }));
}

const findAllApi = 'https://api.parallel.ai/v1beta/findall/runs';

async function collectFindAll(runId: string): Promise<Listing[]> {
  if (!/^findall_[a-z0-9]+$/i.test(runId)) throw new Error('Invalid FindAll run ID');
  const headers = parallelHeaders();
  const result = await (await request(`${findAllApi}/${runId}/result`, { headers })).json() as {
    run: { status: { is_active: boolean } };
    candidates: Array<{
      candidate_id: string; name: string; url: string; match_status: string;
      basis?: Array<{ citations?: Array<{ url: string }> }>;
    }>;
  };
  console.log(`FindAll ${runId}: ${result.run.status.is_active ? 'active, results may be partial' : 'finished'}`);
  return result.candidates.filter(candidate => candidate.match_status === 'matched').map(candidate => ({
    id: `findall:${candidate.candidate_id}`,
    source: 'parallel-findall',
    name: candidate.name,
    sourceUrl: 'https://docs.parallel.ai/findall-api/findall-quickstart',
    website: candidate.url,
    evidenceUrls: candidate.basis?.flatMap(field => field.citations?.map(citation => citation.url) ?? []),
  }));
}

function parallelHeaders() {
  const key = process.env.PARALLEL_API_KEY;
  if (!key) throw new Error('Set PARALLEL_API_KEY locally before using FindAll');
  return { 'x-api-key': key, 'Content-Type': 'application/json' };
}

async function startFindAll(objective: string) {
  const response = await request(findAllApi, {
    method: 'POST', headers: parallelHeaders(),
    body: JSON.stringify({
      entity_type: 'companies', objective, generator: 'core', match_limit: 25,
      match_conditions: [{ name: 'startup', description: 'Public sources identify the company as an independently founded startup and support its inclusion in the requested cohort.' }],
    }),
  });
  const { findall_id: id } = await response.json() as { findall_id?: string };
  if (!id) throw new Error('FindAll returned no run ID');
  console.log(`FindAll submitted: ${id}. Import matches with --findall-result ${id}`);
}

function mergeListing(previous: Listing, next: Listing): Listing {
  return {
    ...previous,
    ...Object.fromEntries(Object.entries(next).filter(([, value]) => value !== '' && value !== undefined)),
    tags: unique([...(previous.tags ?? []), ...(next.tags ?? [])]),
    founders: unique([...(previous.founders ?? []), ...(next.founders ?? [])]),
    aliases: unique([...(previous.aliases ?? []), ...(next.aliases ?? []), previous.name, next.name]),
    evidenceUrls: unique([...(previous.evidenceUrls ?? []), ...(next.evidenceUrls ?? [])]),
    unicorn: previous.unicorn || next.unicorn,
  };
}

function relatedNames(first: Listing, second: Listing) {
  const keys = (listing: Listing) => [listing.name, ...(listing.aliases ?? [])].map(nameKey).filter(Boolean);
  return keys(first).some(left => keys(second).some(right =>
    left === right || (Math.min(left.length, right.length) >= 4 && (left.includes(right) || right.includes(left))),
  ));
}

function groupCompanies(listings: Listing[], previousIds: Record<string, string>) {
  const parents = new Map<Listing, Listing>();
  const byDomain = new Map<string, Listing[]>();
  const byExistingId = new Map<string, Listing>();
  const groups = new Map<Listing, Listing[]>();
  const root = (listing: Listing): Listing => {
    const parent = parents.get(listing);
    if (!parent) return listing;
    const representative = root(parent);
    parents.set(listing, representative);
    return representative;
  };

  // Resolve strong matches before considering names from sources without websites.
  for (const listing of listings) {
    const domain = websiteIdentity(listing.website);
    const existing = previousIds[listing.id];
    const domainMatches = domain ? byDomain.get(domain) ?? [] : [];
    const sameDomain = domainMatches.find(other => relatedNames(listing, other));
    const sameId = existing ? byExistingId.get(existing) : undefined;
    if (sameDomain) parents.set(listing, root(sameDomain));
    if (sameId && root(sameId) !== root(listing)) parents.set(root(listing), root(sameId));
    if (domain) {
      domainMatches.push(listing);
      byDomain.set(domain, domainMatches);
    }
    if (existing && !sameId) byExistingId.set(existing, listing);
  }
  for (const listing of listings) {
    const representative = root(listing);
    const group = groups.get(representative) ?? [];
    group.push(listing);
    groups.set(representative, group);
  }

  const groupsByName = new Map<string, Set<Listing[]>>();
  for (const group of groups.values()) {
    if (!group.some(listing => websiteIdentity(listing.website))) continue;
    for (const listing of group) {
      for (const name of [listing.name, ...(listing.aliases ?? [])]) {
        const key = nameKey(name);
        if (key.length < 4) continue;
        const matches = groupsByName.get(key) ?? new Set<Listing[]>();
        matches.add(group);
        groupsByName.set(key, matches);
      }
    }
  }
  for (const [representative, group] of groups) {
    if (group.length !== 1 || websiteIdentity(group[0].website)) continue;
    const [listing] = group;
    const key = nameKey(listing.name);
    const byName = [...(groupsByName.get(key) ?? [])];
    const requireCountry = key.length < 8 || byName.length > 1;
    const candidates = byName.filter(candidate => {
      const countries = unique(candidate.map(other => other.country));
      if (requireCountry) return Boolean(listing.country) && countries.includes(listing.country!);
      return !listing.country || countries.length === 0 || countries.includes(listing.country);
    });
    if (candidates.length !== 1) continue;
    const [match] = candidates;
    if (match.some(other => other.source === listing.source)) continue;
    match.push(listing);
    groups.delete(representative);
  }
  return [...groups.values()];
}

const columns = [
  'company_id', 'company_name', 'website', 'listed_locations', 'listed_countries',
  'source_cohorts', 'sectors_and_tags', 'listed_founders', 'status_as_reported',
  'unicorn_indicated', 'unicorn_date_as_reported', 'first_startup_status',
  'sources', 'source_record_ids', 'source_urls', 'successful',
];

async function readCatalog(path: string): Promise<Catalog> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as Catalog;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return { listings: [], companyIds: {} };
  }
}

async function runCollectors(collectors: Collector[]) {
  await mkdir(output, { recursive: true });
  const lockPath = join(output, 'import.lock');
  const lock = await open(lockPath, 'wx');
  try {
    const statePath = join(output, 'sources.json');
    const state = await readCatalog(statePath);
    const cached = new Map(state.listings.map(listing => [listing.id, listing]));
    const fetches = await Promise.allSettled(collectors.map(collector => collector.load()));
    for (const [index, result] of fetches.entries()) {
      const { name } = collectors[index];
      if (result.status === 'rejected' || result.value.length === 0) {
        const reason = result.status === 'rejected' ? result.reason : 'no records returned';
        console.error(`${name}: ${String(reason)}. Retained prior observations.`);
        process.exitCode = 1;
        continue;
      }
      for (const listing of result.value) {
        if (!listing.id || !listing.name || !listing.sourceUrl) continue;
        const previous = cached.get(listing.id);
        cached.set(listing.id, previous ? mergeListing(previous, listing) : listing);
      }
      console.log(`${name}: ${result.value.length.toLocaleString()} input records`);
    }

    const listings = [...cached.values()];
    const companyIds: Record<string, string> = {};
    const groups = groupCompanies(listings, state.companyIds);
    const rows = groups.map(group => {
      const preferred = group.find(listing => listing.source === 'yc') ??
        group.find(listing => !['iima', 'accel'].includes(listing.source)) ?? group[0];
      const companyId = group.map(listing => state.companyIds[listing.id]).find(Boolean) ?? preferred.id;
      for (const listing of group) companyIds[listing.id] = companyId;
      const collect = (field: 'location' | 'country' | 'cohort' | 'status' | 'unicornDate' | 'source' | 'id') =>
        unique(group.map(listing => listing[field])).join(' | ');
      return [
        companyId, preferred.name, group.find(listing => websiteIdentity(listing.website))?.website ?? '',
        collect('location'), collect('country'), collect('cohort'),
        unique(group.flatMap(listing => listing.tags ?? [])).join(' | '),
        unique(group.flatMap(listing => listing.founders ?? [])).join(' | '),
        collect('status'), group.some(listing => listing.unicorn) ? 'yes' : '',
        collect('unicornDate'), 'unknown',
        collect('source'), collect('id'),
        unique(group.flatMap(listing => [listing.sourceUrl, ...(listing.evidenceUrls ?? [])])).join(' | '),
        group.some(isSuccessfulCompanyListing) ? 'true' : '',
      ];
    });
    rows.sort((left, right) => left[0].localeCompare(right[0]));
    const csv = toCsv([columns, ...rows]);
    await replaceFile(statePath, JSON.stringify({ listings, companyIds }) + '\n');
    await replaceFile(join(output, 'companies.csv'), csv);
    console.log(`Saved ${rows.length.toLocaleString()} company rows from ${listings.length.toLocaleString()} unique source records in ${output}/companies.csv`);
  } finally {
    await lock.close();
    await rm(lockPath);
  }
}

const [option, argument, ...extra] = process.argv.slice(2);
if (extra.length || (option && !['--findall', '--findall-result'].includes(option)) || (option && !argument?.trim())) {
  throw new Error('Usage: node scripts/collect-startups.ts [--findall "objective" | --findall-result run_id]');
}

if (option === '--findall') {
  await startFindAll(argument);
} else if (option === '--findall-result') {
  await runCollectors([{ name: 'Parallel FindAll', load: () => collectFindAll(argument) }]);
} else {
  await runCollectors([
    { name: 'YC public feed', load: collectYc },
    { name: 'Multi-program public feed', load: collectMultiple },
    { name: 'IIMA Ventures', load: collectIima },
    { name: 'Neo public portfolio index', load: collectNeo },
    { name: 'Accel', load: collectAccel },
    { name: 'CB Insights unicorn list', load: collectUnicorns },
  ]);
}
