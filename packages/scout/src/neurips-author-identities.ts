import { z } from 'zod';
import { conferenceDefaultYear, conferencePaperUrl, conferenceYearSchema, normalizeAuthorName } from './conference-paper-candidate.ts';
import { collectVirtualConferencePapers } from './sources/conference-papers.ts';

const catalogAuthorId = z.number().int().positive();
export const neuripsAuthorEvidenceSchema = z.object({
  year: conferenceYearSchema,
  papers: z.array(z.object({
    signalUrl: z.httpUrl(),
    paperId: z.string().regex(/^\d+$/),
    title: z.string().min(1),
    authors: z.array(z.object({ catalogId: catalogAuthorId, name: z.string().min(1) })).min(1),
  })).min(1),
});

export async function collectNeuripsAuthorEvidence(yearInput = conferenceDefaultYear('neurips')) {
  const year = conferenceYearSchema.parse(yearInput);
  const entries = await collectVirtualConferencePapers('neurips', year);
  const papers = entries.flatMap(({ paper, authors }) => {
    const normalized = authors.map(({ fullname, id, url }) => ({
      name: normalizeAuthorName(fullname), id, url,
    }));
    const identified = normalized.flatMap(({ name, id, url }) => {
      const validId = catalogAuthorId.safeParse(id);
      if (!name || !validId.success || typeof url !== 'string' ||
          !/^https?:\/\/neurips\.cc\/api\/miniconf\/users\/\d+\?format=json$/.test(url) ||
          new URL(url).pathname !== `/api/miniconf/users/${validId.data}` ||
          normalized.filter((author) => author.name === name || author.id === id).length !== 1) return [];
      return [{ name, catalogId: validId.data }];
    });
    return identified.length ? [{
      signalUrl: conferencePaperUrl(paper), paperId: paper.paperId, title: paper.title, authors: identified,
    }] : [];
  });
  return neuripsAuthorEvidenceSchema.parse({ year, papers });
}
