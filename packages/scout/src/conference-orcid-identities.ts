import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod';
import { normalizeAuthorName, openReviewForumIdSchema } from './conference-paper-candidate.ts';
import { paperResult } from './result.ts';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { addOpenReviewAuthors } from './sources/openreview-authors.ts';
import { addProfile, orcidUrl } from './sources/public-metadata.ts';

export const conferenceOrcidYear = '2026';
export const conferenceOrcidSourceSchema = z.enum(['iclr', 'icml']);
export type ConferenceOrcidSource = z.infer<typeof conferenceOrcidSourceSchema>;
type SnapshotSource = ConferenceOrcidSource | 'colm' | 'mlsys';
const snapshotRoot = 'https://huggingface.co/datasets/latkes/ai-research-index-iclr-openreview/resolve/4c9e09931a7814d7500630ffd064b74f1c01bcf3/papers';

export function conferenceOrcidSnapshotUrl(source: SnapshotSource) {
  return `${snapshotRoot}/${source}-${conferenceOrcidYear}/papers.jsonl`;
}
const anthologyRevision = 'a19cb45';
const anthologyCollections = ['2026.acl', '2026.emnlp', '2025.naacl'];
const anthologyPaths = new Set(['collection.volume', 'collection.volume.paper', 'collection.volume.paper.author']);
const authorId = z.string().regex(/^~[^\s@/?#]+\d$/u);
const orcidId = z.string().refine((id) => orcidUrl(id) === `https://orcid.org/${id}`);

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
  title: z.string(),
  authors: z.array(z.string()),
  authorids: z.array(z.string()),
});

async function fetchText(url: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(90_000);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`Could not download identity evidence (HTTP ${response.status}): ${url}`);
  }
  return response.text();
}

async function readAnthology(collection: string, signal?: AbortSignal) {
  const file = `data/xml/${collection}.xml`;
  const xml = await fetchText(`https://raw.githubusercontent.com/acl-org/acl-anthology/${anthologyRevision}/${file}`, signal);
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
  const { collectVirtualConferencePapers } = await import('./sources/conference-papers.ts');
  const catalog = (await collectVirtualConferencePapers(source, conferenceOrcidYear))
    .map(({ paper }) => paperResult(paper, new Date().toISOString()));
  return readConferenceIdentities(source, catalog, false);
}

export async function addPinnedConferenceIdentities(source: SnapshotSource, catalog: SignalWithPeople[], signal?: AbortSignal) {
  await readConferenceIdentities(source, catalog, true, signal);
}

async function readConferenceIdentities(source: SnapshotSource, catalog: SignalWithPeople[], attach: boolean, signal?: AbortSignal) {
  const snapshotUrl = conferenceOrcidSnapshotUrl(source);
  const [snapshot, claimResults] = await Promise.all([
    fetchText(snapshotUrl, signal),
    Promise.allSettled(anthologyCollections.map((collection) => readAnthology(collection, signal))),
  ]);
  const failure = claimResults.find((claim) => claim.status === 'rejected');
  if (!attach && failure?.status === 'rejected') throw failure.reason;
  signal?.throwIfAborted();
  const claims = failure ? [] : claimResults.flatMap((claim) => claim.status === 'fulfilled' ? claim.value : []);
  const orcidsByAuthor = new Map<string, Map<string, { evidenceUrl: string; paperUrl: string }>>();
  for (const { id, orcid, evidenceUrl, paperUrl } of claims) {
    const orcids = orcidsByAuthor.get(id) ?? new Map<string, { evidenceUrl: string; paperUrl: string }>();
    if (!orcids.has(orcid)) orcids.set(orcid, { evidenceUrl, paperUrl });
    orcidsByAuthor.set(id, orcids);
  }

  const byForum = new Map<string, z.infer<typeof openReviewPaperSchema> | null>();
  const byTitle = new Map<string, z.infer<typeof openReviewPaperSchema> | null>();
  const venues = { iclr: 'ICLR.cc', icml: 'ICML.cc', colm: 'colmweb.org/COLM', mlsys: 'MLSys.org' };
  const venue = `${venues[source]}/${conferenceOrcidYear}/Conference`;
  for (const line of snapshot.split('\n')) {
    if (!line.trim()) continue;
    const row = openReviewPaperSchema.safeParse(JSON.parse(line));
    if (!row.success || row.data.venueid !== venue) continue;
    const { id, title } = row.data;
    byForum.set(id, byForum.has(id) ? null : row.data);
    const key = normalizeAuthorName(title);
    byTitle.set(key, byTitle.has(key) ? null : row.data);
  }
  if (!attach && (!byForum.size || !orcidsByAuthor.size || !catalog.length)) {
    throw new Error(`${source.toUpperCase()} or Anthology identity data is missing.`);
  }

  const result: z.infer<typeof conferenceOrcidLinkSchema>[] = [];
  for (const { signal, people } of catalog) {
    const forum = openReviewForumIdSchema.safeParse(signal.extra.forumId ?? new URL(signal.url).searchParams.get('id')).data;
    const row = source === 'mlsys' ? byTitle.get(normalizeAuthorName(signal.title)) : forum && byForum.get(forum);
    const names = people.map(({ name }) => normalizeAuthorName(name));
    if (!row || row.authors.length !== names.length || row.authorids.length !== names.length ||
        new Set(names).size !== names.length || new Set(row.authorids).size !== names.length ||
        !row.authors.every((name, index) => normalizeAuthorName(name) === names[index])) continue;

    const forumUrl = `https://openreview.net/forum?id=${row.id}`;
    if (attach) addOpenReviewAuthors({ signal, people }, row.authors, row.authorids, [snapshotUrl, signal.url, forumUrl]);
    for (const [index, id] of row.authorids.entries()) {
      const orcids = orcidsByAuthor.get(id);
      if (orcids?.size !== 1) continue;
      const [orcid, { evidenceUrl, paperUrl }] = orcids.entries().next().value!;
      if (attach) {
        addProfile(people[index], 'orcid', `https://orcid.org/${orcid}`, snapshotUrl, signal.url, forumUrl, evidenceUrl, paperUrl);
        continue;
      }
      result.push(conferenceOrcidLinkSchema.parse({
        forumId: row.id, paperId: signal.extra.paperId, title: signal.title,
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
