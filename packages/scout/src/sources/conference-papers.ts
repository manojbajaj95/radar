import { z } from 'zod';
import {
  conferenceLabel, conferencePaperCandidateSchema, conferenceYearSchema, defaultConferenceYear,
  openReviewForumIdSchema, type ConferencePaperCandidate, type ConferenceSource,
} from '@boldcap/scout/conference-paper-candidate';
import { paperResult } from '@boldcap/scout/result';

const catalogSchema = z.object({ results: z.array(z.unknown()) });
const entrySchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  authors: z.array(z.object({ fullname: z.string() })),
  sourceurl: z.string(),
  visible: z.literal(true),
  decision: z.string().regex(/^Accept(?:\s*\(|$)/i),
  virtualsite_url: z.string(),
  paper_url: z.string().nullish(),
});

export async function collectConferencePapers(source: ConferenceSource, yearInput = defaultConferenceYear, signal?: AbortSignal) {
  const year = conferenceYearSchema.parse(yearInput);
  const label = conferenceLabel({ source, year });
  const url = `https://${source}.cc/static/virtual/data/${source}-${year}-orals-posters.json`;
  const timeout = AbortSignal.timeout(60_000);
  const response = await fetch(url, { cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`${label} paper catalog returned HTTP ${response.status}.`);
  const catalog = catalogSchema.safeParse(await response.json());
  if (!catalog.success) throw new Error(`Could not read the ${label} paper catalog.`);

  const mainTrack = `https://openreview.net/group?id=${source === 'icml' ? 'ICML' : 'NeurIPS'}.cc/${year}/Conference`;
  const candidates = new Map<string, ConferencePaperCandidate>();
  for (const entry of catalog.data.results) {
    const parsed = entrySchema.safeParse(entry);
    if (!parsed.success || parsed.data.sourceurl !== mainTrack) continue;
    const { id, name, authors, virtualsite_url, paper_url } = parsed.data;
    const page = virtualsite_url.match(/^\/virtual\/(\d{4})\/(poster|oral)\/(\d+)$/);
    if (!page || page[1] !== year || page[3] !== String(id)) continue;
    const forum = paper_url?.match(/^https:\/\/openreview\.net\/forum\?id=([A-Za-z0-9_-]+)$/)?.[1];
    const forumId = openReviewForumIdSchema.safeParse(forum).data;
    const names = authors.map(({ fullname }) => fullname.trim()).filter(Boolean);
    if (names.some((name) => /^(?:anonymous(?: author(?:s)?)?|withheld)$/i.test(name))) continue;
    const candidate = conferencePaperCandidateSchema.safeParse({
      source, year, paperId: String(id), title: name, authors: names, presentation: page[2], forumId,
    });
    if (candidate.success) candidates.set(forumId ?? String(id), candidate.data);
  }
  const observedAt = new Date().toISOString();
  return [...candidates.values()].map((paper) => paperResult(paper, observedAt));
}
