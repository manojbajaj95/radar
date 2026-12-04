import { z } from 'zod';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { addProfile, matchRoster, publicResponse } from './public-metadata.ts';

export const catalogAuthor = z.object({
  fullname: z.string(),
  id: z.unknown().optional(),
  url: z.unknown().optional(),
  institution: z.string().nullish().catch(undefined),
});
type CatalogAuthor = z.infer<typeof catalogAuthor>;

export function attachVirtualCatalogAuthors(result: SignalWithPeople, authors: CatalogAuthor[],
  hosts: string[], catalog: string) {
  if (!matchRoster(result, authors.map(({ fullname }) => fullname))) return;
  for (const [index, { id, url, institution }] of authors.entries()) {
    const person = result.people[index];
    if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0 &&
        authors.filter((author) => author.id === id).length === 1) {
      const path = `/api/miniconf/users/${id}?format=json`;
      const host = hosts.find((host) => url === `https://${host}${path}` || url === `http://${host}${path}`);
      if (host) addProfile(person, 'other', `https://${host}${path}`, catalog, result.signal.url);
    }
    const name = institution?.trim();
    if (name && !/^(?:n\/a|none|unknown|-)$/i.test(name)) person.companyAffiliations = [{
      organizationName: name, status: 'unknown', evidenceUrls: [catalog, result.signal.url],
    }];
  }
}

const catalogSchema = z.object({ results: z.array(z.unknown()) });
const paperSchema = z.object({
  name: z.string(),
  virtualsite_url: z.string(),
  authors: z.array(catalogAuthor),
  visible: z.literal(true),
  sourceurl: z.string(),
});

export async function addProceedingsCatalogAuthors(results: SignalWithPeople[], source: 'colm' | 'mlsys',
  year: string, signal?: AbortSignal) {
  const host = source === 'colm' ? 'colm.eventhosts.cc' : 'mlsys.org';
  const catalog = `https://${host}/static/virtual/data/${source}-${year}-orals-posters.json`;
  const response = await publicResponse(catalog, signal);
  const parsed = catalogSchema.safeParse(await response?.json().catch(() => undefined));
  if (!parsed.success) return;
  const group = source === 'colm' ? 'colmweb.org/COLM' : 'MLSys.org';
  const venue = `https://openreview.net/group?id=${group}/${year}/Conference`;
  const papers = new Map<string, z.infer<typeof paperSchema> | null>();
  for (const entry of parsed.data.results) {
    const paper = paperSchema.safeParse(entry).data;
    if (!paper || paper.sourceurl !== venue || !paper.virtualsite_url.startsWith(`/virtual/${year}/`)) continue;
    const title = paper.name.normalize('NFC').trim().replace(/\s+/g, ' ');
    papers.set(title, papers.has(title) ? null : paper);
  }
  const hosts = source === 'colm' ? [host, 'colm.cc'] : [host];
  for (const result of results) {
    const paper = papers.get(result.signal.title.normalize('NFC').trim().replace(/\s+/g, ' '));
    if (paper) attachVirtualCatalogAuthors(result, paper.authors, hosts, catalog);
  }
}
