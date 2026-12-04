import { z } from 'zod';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { addIndexedPreprintAuthors } from './openalex-authors.ts';
import { addProfile, inBatches, matchRoster, orcidUrl, publicResponse } from './public-metadata.ts';

const creatorsSchema = z.object({
  id: z.string(),
  attributes: z.object({
    creators: z.array(z.object({
      name: z.string(),
      givenName: z.string().nullish(),
      familyName: z.string().nullish(),
      affiliation: z.array(z.object({ name: z.string().trim().min(1) })).catch([]),
      nameIdentifiers: z.array(z.object({ nameIdentifier: z.string(), nameIdentifierScheme: z.string() })).default([]),
    })),
  }),
});
const pageSchema = z.object({ data: z.array(z.unknown()) });

export async function addPreprintAuthors(results: SignalWithPeople[], signal?: AbortSignal) {
  const papers = new Map(results.map((result) => [`10.48550/arxiv.${result.signal.extra.paperId}`.toLowerCase(), result]));
  const ids = [...papers.keys()];
  const requests: string[][] = [];
  for (let index = 0; index < ids.length; index += 50) requests.push(ids.slice(index, index + 50));
  await inBatches(requests, 3, async (batch) => {
    const query = new URLSearchParams({ ids: batch.join(','), 'page[size]': String(batch.length) });
    const response = await publicResponse(`https://api.datacite.org/dois?${query}`, signal);
    const page = pageSchema.safeParse(await response?.json().catch(() => undefined));
    if (!page.success) return;
    for (const entry of page.data.data) {
      const parsed = creatorsSchema.safeParse(entry);
      if (!parsed.success) continue;
      const { id, attributes: { creators } } = parsed.data;
      const paper = papers.get(id.toLowerCase());
      if (!paper) continue;
      const names = creators.map(({ givenName, familyName, name }) => givenName && familyName ? `${givenName} ${familyName}` : name);
      if (!matchRoster(paper, names)) continue;
      for (const [index, creator] of creators.entries()) {
        const orcids = new Set(creator.nameIdentifiers.filter((identifier) => identifier.nameIdentifierScheme.toLowerCase() === 'orcid')
          .map(({ nameIdentifier }) => orcidUrl(nameIdentifier)).filter((url) => url !== undefined));
        const [orcid] = orcids;
        const person = paper.people[index];
        const evidenceUrl = `https://api.datacite.org/dois/${id}`;
        if (orcids.size === 1) addProfile(person, 'orcid', orcid, evidenceUrl);
        if (creator.affiliation.length) {
          person.companyAffiliations = [...new Set(creator.affiliation.map(({ name }) => name))].map((organizationName) => ({
            organizationName, status: 'unknown', evidenceUrls: [evidenceUrl],
          }));
        }
      }
    }
  });
  await addIndexedPreprintAuthors(results, signal);
  return results;
}
