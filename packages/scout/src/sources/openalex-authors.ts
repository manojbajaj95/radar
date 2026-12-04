import { z } from 'zod';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { addProfile, inBatches, matchRoster, orcidUrl, publicResponse } from './public-metadata.ts';

const worksPage = z.object({
  meta: z.object({ next_cursor: z.string().nullish() }),
  results: z.array(z.unknown()),
});
const workSchema = z.object({
  id: z.string().regex(/^https:\/\/openalex\.org\/W\d+$/),
  doi: z.string().nullish(),
  title: z.string(),
  authorships: z.array(z.object({
    raw_author_name: z.string().nullish(),
    raw_orcid: z.string().nullish(),
    raw_affiliation_strings: z.array(z.string()).default([]),
    author: z.object({ id: z.string().nullish() }),
  })),
});
type Work = z.infer<typeof workSchema>;

// Source IDs identify the proceedings series in OpenAlex.
const proceedings = {
  cvpr: 'S4210176548',
  iccv: 'S4363607764',
  mlsys: 'S4306523471',
  osdi: 'S4306420647',
} as const;

function titleKey(title: string) {
  return title.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[.]$/, '').toLowerCase();
}

function authorNames(work: Work) {
  return work.authorships.map(({ raw_author_name }) => {
    const name = raw_author_name ?? '';
    const comma = /^([^,]+), ([^,]+)$/.exec(name);
    return comma ? `${comma[2]} ${comma[1]}` : name;
  });
}

function attach(result: SignalWithPeople, work: Work) {
  if (titleKey(result.signal.title) !== titleKey(work.title) ||
      !matchRoster(result, authorNames(work))) return;
  for (const [index, authorship] of work.authorships.entries()) {
    const person = result.people[index];
    const author = authorship.author.id;
    if (author && /^https:\/\/openalex\.org\/A\d+$/.test(author) &&
        work.authorships.filter(({ author: entry }) => entry.id === author).length === 1) {
      addProfile(person, 'other', author, work.id);
    }
    // A profile can acquire an ORCID from a different publication. Accept the DOI record's assertion.
    const orcid = authorship.raw_orcid && orcidUrl(authorship.raw_orcid);
    if (orcid && !person.links?.some((link) => link.kind === 'orcid' && link.url !== orcid)) {
      addProfile(person, 'orcid', orcid, work.id);
    }
    const institutions = [...new Set(authorship.raw_affiliation_strings.map((value) => value.trim()).filter(Boolean))];
    if (!person.companyAffiliations?.length && institutions.length) {
      person.companyAffiliations = institutions.map((organizationName) => ({
        organizationName, status: 'unknown', evidenceUrls: [work.id],
      }));
    }
  }
}

async function fetchWorks(filter: string, cursor: string, signal?: AbortSignal) {
  const query = new URLSearchParams({
    filter, cursor, per_page: '100', select: 'id,doi,title,authorships',
  });
  const response = await publicResponse(`https://api.openalex.org/works?${query}`, signal);
  return worksPage.safeParse(await response?.json().catch(() => undefined)).data;
}

export async function addIndexedPreprintAuthors(results: SignalWithPeople[], signal?: AbortSignal) {
  const byDoi = new Map(results.map((result) => [`10.48550/arxiv.${result.signal.extra.paperId}`.toLowerCase(), result]));
  const ids = [...byDoi.keys()];
  const batches: string[][] = [];
  for (let index = 0; index < ids.length; index += 75) batches.push(ids.slice(index, index + 75));
  await inBatches(batches, 3, async (batch) => {
    const page = await fetchWorks(`doi:${batch.join('|')}`, '*', signal);
    for (const entry of page?.results ?? []) {
      const work = workSchema.safeParse(entry).data;
      const doi = work?.doi?.toLowerCase().replace(/^https:\/\/doi\.org\//, '');
      const result = doi && byDoi.get(doi);
      if (result && work) attach(result, work);
    }
  });
}

export async function addIndexedProceedingsAuthors(results: SignalWithPeople[], source: keyof typeof proceedings,
  year: string, signal?: AbortSignal) {
  const candidates = new Map<string, SignalWithPeople | null>();
  for (const result of results) {
    const title = titleKey(result.signal.title);
    candidates.set(title, candidates.has(title) ? null : result);
  }
  const matches = new Map<SignalWithPeople, Work | null>();
  const filter = `locations.source.id:${proceedings[source]},publication_year:${year}`;
  let cursor: string | undefined = '*';
  while (cursor) {
    const page = await fetchWorks(filter, cursor, signal);
    if (!page) break;
    for (const entry of page.results) {
      const work = workSchema.safeParse(entry).data;
      if (!work) continue;
      const result = candidates.get(titleKey(work.title));
      if (!result || !matchRoster(result, authorNames(work))) continue;
      matches.set(result, matches.has(result) ? null : work);
    }
    const next: string | null | undefined = page.meta.next_cursor;
    cursor = next && next !== cursor ? next : undefined;
  }
  for (const [result, work] of matches) if (work) attach(result, work);
}
