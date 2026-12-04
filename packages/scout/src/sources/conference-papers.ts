import { z } from 'zod';
import {
  conferenceDefaultYear, conferenceLabel, conferencePaperCandidateSchema, conferenceYearSchema,
  openReviewForumIdSchema, type ConferencePaperCandidate, type ConferenceSource, type virtualConferenceSourceSchema,
} from '@boldcap/scout/conference-paper-candidate';
import { paperResult } from '@boldcap/scout/result';
import { addPinnedConferenceIdentities, conferenceOrcidYear } from '../conference-orcid-identities.ts';
import { addOpenReviewVenueAuthors } from './openreview-authors.ts';
import { attachVirtualCatalogAuthors, catalogAuthor } from './virtual-catalog-authors.ts';
import { collectProceedings } from './proceedings.ts';

const catalogSchema = z.object({ results: z.array(z.unknown()) });
const entrySchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  authors: z.array(catalogAuthor),
  sourceurl: z.string(),
  visible: z.literal(true),
  decision: z.string().regex(/^Accept(?:\s*\(|$)/i),
  virtualsite_url: z.string(),
  paper_url: z.string().nullish(),
});

export async function collectConferencePapers(source: ConferenceSource, yearInput = conferenceDefaultYear(source), signal?: AbortSignal) {
  const year = conferenceYearSchema.parse(yearInput);
  if (source !== 'icml' && source !== 'neurips' && source !== 'iclr') return collectProceedings(source, year, signal);
  const entries = await collectVirtualConferencePapers(source, year, signal);
  const observedAt = new Date().toISOString();
  const catalog = virtualConferenceCatalogUrl(source, year);
  const results = entries.map(({ paper, authors }) => {
    const result = paperResult(paper, observedAt);
    attachVirtualCatalogAuthors(result, authors, [`${source}.cc`], catalog);
    return result;
  });
  if (year === conferenceOrcidYear && (source === 'iclr' || source === 'icml')) {
    try {
      await addPinnedConferenceIdentities(source, results, signal);
    } catch {
      signal?.throwIfAborted();
      await addOpenReviewVenueAuthors(results, `${source.toUpperCase()}.cc/${year}/Conference`, signal);
    }
  } else {
    const venue = source === 'neurips' ? 'NeurIPS' : source.toUpperCase();
    await addOpenReviewVenueAuthors(results, `${venue}.cc/${year}/Conference`, signal);
  }
  return results;
}

type VirtualConferenceSource = z.infer<typeof virtualConferenceSourceSchema>;
type CatalogAuthor = z.infer<typeof entrySchema>['authors'][number];

export function virtualConferenceCatalogUrl(source: VirtualConferenceSource, year: string) {
  return `https://${source}.cc/static/virtual/data/${source}-${year}-orals-posters.json`;
}

export async function collectVirtualConferencePapers(source: VirtualConferenceSource, year: string, signal?: AbortSignal) {
  const label = conferenceLabel({ source, year });
  const url = virtualConferenceCatalogUrl(source, year);
  const timeout = AbortSignal.timeout(110_000);
  const response = await fetch(url, { cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`${label} paper catalog returned HTTP ${response.status}.`);
  const catalog = catalogSchema.safeParse(await response.json());
  if (!catalog.success) throw new Error(`Could not read the ${label} paper catalog.`);

  const venue = source === 'neurips' ? 'NeurIPS' : source.toUpperCase();
  const mainTrack = `https://openreview.net/group?id=${venue}.cc/${year}/Conference`;
  const candidates = new Map<string, { paper: ConferencePaperCandidate; authors: CatalogAuthor[] }>();
  for (const entry of catalog.data.results) {
    const parsed = entrySchema.safeParse(entry);
    if (!parsed.success || parsed.data.sourceurl !== mainTrack) continue;
    const { id, name, authors, virtualsite_url, paper_url } = parsed.data;
    const page = virtualsite_url.match(source === 'iclr'
      ? /^\/virtual\/(\d{4})\/(poster|oral|spotlight)\/(\d+)$/
      : /^\/virtual\/(\d{4})\/(poster|oral)\/(\d+)$/);
    if (!page || page[1] !== year || page[3] !== String(id)) continue;
    const forum = paper_url?.match(/^https:\/\/openreview\.net\/forum\?id=([A-Za-z0-9_-]+)$/)?.[1];
    const forumId = openReviewForumIdSchema.safeParse(forum).data;
    const names = authors.map(({ fullname }) => fullname.trim()).filter(Boolean);
    if (names.some((name) => /^(?:anonymous(?: author(?:s)?)?|withheld)$/i.test(name))) continue;
    const candidate = conferencePaperCandidateSchema.safeParse({
      source, year, paperId: String(id), title: name, authors: names, presentation: page[2], forumId,
    });
    if (candidate.success) candidates.set(forumId ?? String(id), { paper: candidate.data, authors });
  }
  return [...candidates.values()];
}
