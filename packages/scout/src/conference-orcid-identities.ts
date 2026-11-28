import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod';
import { normalizeAuthorName, openReviewForumIdSchema } from './conference-paper-candidate.ts';
import { collectConferencePapers } from './sources/conference-papers.ts';

export const conferenceOrcidYear = '2026';
export const conferenceOrcidSourceSchema = z.enum(['iclr', 'icml']);
export type ConferenceOrcidSource = z.infer<typeof conferenceOrcidSourceSchema>;
const snapshotRoot = 'https://huggingface.co/datasets/latkes/ai-research-index-iclr-openreview/resolve/4c9e09931a7814d7500630ffd064b74f1c01bcf3/papers';

export function conferenceOrcidSnapshotUrl(source: ConferenceOrcidSource) {
  return `${snapshotRoot}/${source}-${conferenceOrcidYear}/papers.jsonl`;
}
const anthologyRevision = 'a19cb45';
const anthologyCollections = ['2026.acl', '2026.emnlp', '2025.naacl'];
const anthologyPaths = new Set(['collection.volume', 'collection.volume.paper', 'collection.volume.paper.author']);
const authorId = z.string().regex(/^~[^\s@/?#]+\d$/u);
const orcidId = z.string().regex(/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/).refine((value) => {
  const digits = value.replace(/-/g, '');
  const total = [...digits.slice(0, -1)].reduce((sum, digit) => (sum + Number(digit)) * 2, 0);
  const check = (12 - total % 11) % 11;
  return digits.at(-1) === (check === 10 ? 'X' : String(check));
});

export const conferenceOrcidLinkSchema = z.object({
  forumId: openReviewForumIdSchema,
  paperId: z.string().regex(/^\d+$/),
  title: z.string().min(1),
  name: z.string().min(1),
  roster: z.array(z.string().min(1)).min(1).optional(),
  openReviewId: authorId,
  orcid: orcidId,
  anthologyEvidenceUrl: z.httpUrl(),
  anthologyPaperUrl: z.httpUrl(),
  openReviewSnapshotUrl: z.httpUrl(),
});

const anthologySchema = z.object({
  collection: z.object({
    id: z.string(),
    volume: z.array(z.object({
      id: z.string(),
      paper: z.array(z.object({
        id: z.string(),
        author: z.array(z.object({ openreview: z.string().optional(), orcid: z.string().optional() })).default([]),
      })).default([]),
    })),
  }),
});
const openReviewPaperSchema = z.object({
  id: openReviewForumIdSchema,
  accepted: z.literal(true),
  venueid: z.string(),
  authors: z.array(z.string()),
  authorids: z.array(z.string()),
});

async function fetchText(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Could not download identity evidence (HTTP ${response.status}): ${url}`);
  }
  return response.text();
}

async function readAnthology(collection: string) {
  const file = `data/xml/${collection}.xml`;
  const xml = await fetchText(`https://raw.githubusercontent.com/acl-org/acl-anthology/${anthologyRevision}/${file}`);
  const parser = new XMLParser({
    ignoreAttributes: false, attributeNamePrefix: '', processEntities: false,
    isArray: (_name, path) => typeof path === 'string' && anthologyPaths.has(path),
  });
  const data = anthologySchema.parse(parser.parse(xml));
  if (data.collection.id !== collection) throw new Error(`Unexpected Anthology collection: ${collection}.`);
  const evidenceUrl = `https://github.com/acl-org/acl-anthology/blob/${anthologyRevision}/${file}`;
  return data.collection.volume.flatMap((volume) => volume.paper.flatMap((paper) => {
    const paperUrl = `https://aclanthology.org/${collection}-${volume.id}.${paper.id}/`;
    return paper.author.flatMap(({ openreview, orcid }) => {
      const id = authorId.safeParse(openreview);
      const identifier = orcidId.safeParse(orcid);
      return id.success && identifier.success ? [{ id: id.data, orcid: identifier.data, evidenceUrl, paperUrl }] : [];
    });
  }));
}

export async function collectConferenceOrcidLinks(source: ConferenceOrcidSource) {
  const snapshotUrl = conferenceOrcidSnapshotUrl(source);
  const [catalog, snapshot, claims] = await Promise.all([
    collectConferencePapers(source, conferenceOrcidYear),
    fetchText(snapshotUrl),
    Promise.all(anthologyCollections.map(readAnthology)),
  ]);
  const orcidsByAuthor = new Map<string, Map<string, { evidenceUrl: string; paperUrl: string }>>();
  for (const { id, orcid, evidenceUrl, paperUrl } of claims.flat()) {
    const orcids = orcidsByAuthor.get(id) ?? new Map<string, { evidenceUrl: string; paperUrl: string }>();
    if (!orcids.has(orcid)) orcids.set(orcid, { evidenceUrl, paperUrl });
    orcidsByAuthor.set(id, orcids);
  }

  const byForum = new Map<string, z.infer<typeof openReviewPaperSchema> | null>();
  const venue = `${source.toUpperCase()}.cc/${conferenceOrcidYear}/Conference`;
  for (const line of snapshot.split('\n')) {
    if (!line.trim()) continue;
    const row = openReviewPaperSchema.safeParse(JSON.parse(line));
    if (row.success && row.data.venueid === venue) byForum.set(row.data.id, byForum.has(row.data.id) ? null : row.data);
  }
  if (!byForum.size || !orcidsByAuthor.size || !catalog.length) {
    throw new Error(`${source.toUpperCase()} or Anthology identity data is missing.`);
  }

  const result: z.infer<typeof conferenceOrcidLinkSchema>[] = [];
  for (const { signal, people } of catalog) {
    const forumId = openReviewForumIdSchema.safeParse(signal.extra.forumId);
    if (!forumId.success) continue;
    const row = byForum.get(forumId.data);
    const names = people.map(({ name }) => normalizeAuthorName(name));
    if (!row || row.authors.length !== names.length || row.authorids.length !== names.length ||
        new Set(names).size !== names.length || new Set(row.authorids).size !== names.length ||
        !row.authors.every((name, index) => normalizeAuthorName(name) === names[index])) continue;

    for (const [index, id] of row.authorids.entries()) {
      const orcids = orcidsByAuthor.get(id);
      if (orcids?.size !== 1) continue;
      const [orcid, { evidenceUrl, paperUrl }] = orcids.entries().next().value!;
      result.push(conferenceOrcidLinkSchema.parse({
        forumId: forumId.data, paperId: signal.extra.paperId, title: signal.title,
        name: names[index], roster: names, openReviewId: id, orcid,
        anthologyEvidenceUrl: evidenceUrl, anthologyPaperUrl: paperUrl, openReviewSnapshotUrl: snapshotUrl,
      }));
    }
  }
  return result;
}

export const iclrAuthorLinkSchema = conferenceOrcidLinkSchema;

export function collectIclrAuthorLinks() {
  return collectConferenceOrcidLinks('iclr');
}
