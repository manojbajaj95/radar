import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { addProfile, matchRoster, orcidUrl, publicResponse } from './public-metadata.ts';

const collectionSchema = z.object({
  collection: z.object({
    id: z.string(),
    volume: z.array(z.object({
      id: z.string(),
      paper: z.array(z.object({
        id: z.string(),
        author: z.array(z.object({
          first: z.string().optional(),
          last: z.string().optional(),
          orcid: z.string().optional(),
          openreview: z.string().optional(),
        })).default([]),
      })).default([]),
    })),
  }),
});
const arrayPaths = new Set(['collection.volume', 'collection.volume.paper', 'collection.volume.paper.author']);

export async function addAnthologyAuthors(results: SignalWithPeople[], collection: string, signal?: AbortSignal) {
  const url = `https://raw.githubusercontent.com/acl-org/acl-anthology/master/data/xml/${collection}.xml`;
  const response = await publicResponse(url, signal);
  if (!response) return;
  const parser = new XMLParser({
    ignoreAttributes: false, attributeNamePrefix: '', processEntities: false, parseTagValue: false,
    isArray: (_name, path) => typeof path === 'string' && arrayPaths.has(path),
  });
  const xml = await response.text().catch(() => '');
  const data = collectionSchema.safeParse(parser.parse(xml));
  if (!data.success || data.data.collection.id !== collection) return;
  const byPaper = new Map(results.map((result) => [result.signal.extra.paperId, result]));
  for (const volume of data.data.collection.volume) {
    for (const paper of volume.paper) {
      const result = byPaper.get(`${collection}-${volume.id}.${paper.id}`);
      if (!result || !matchRoster(result, paper.author.map(({ first, last }) => [first, last].filter(Boolean).join(' ')))) continue;
      for (const [index, author] of paper.author.entries()) {
        const orcid = author.orcid && orcidUrl(author.orcid);
        const person = result.people[index];
        if (orcid) addProfile(person, 'orcid', orcid, result.signal.url, url);
        if (author.openreview && /^~[^\s@/?#]+\d$/u.test(author.openreview)) {
          addProfile(person, 'openreview', `https://openreview.net/profile?id=${encodeURIComponent(author.openreview)}`,
            result.signal.url, url);
        }
      }
    }
  }
}
