import { z } from 'zod';
import { huggingFaceAccountIdSchema } from '@boldcap/domain/person';
import {
  huggingFacePaperCandidateSchema, huggingFacePaperDateSchema, huggingFaceToday,
} from '@boldcap/scout/hugging-face-paper-candidate';
import { paperResult } from '@boldcap/scout/result';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { addPreprintAuthors } from './arxiv-identities.ts';
import { addProfile, matchRoster } from './public-metadata.ts';

const dailyPapersApi = 'https://huggingface.co/api/daily_papers';
const feedSchema = z.array(z.object({ paper: z.unknown() }));
const paperSchema = z.object({
  id: z.string(),
  title: z.string(),
  submittedOnDailyAt: z.iso.datetime().nullish(),
  upvotes: z.number(),
  authors: z.array(z.object({
    name: z.string(),
    hidden: z.boolean().optional(),
    status: z.string().nullish(),
    user: z.object({
      user: z.string().regex(/^[a-z\d][a-z\d_.-]*$/i), type: z.literal('user'),
      _id: huggingFaceAccountIdSchema.optional().catch(undefined),
    }).nullish().catch(undefined),
  })),
});

export async function readHuggingFaceEdition(date: string, signal?: AbortSignal) {
  const edition = huggingFacePaperDateSchema.parse(date);
  // A local date ahead of Hugging Face's UTC date has no edition yet.
  if (edition > new Date().toISOString().slice(0, 10)) return [];
  const url = new URL(dailyPapersApi);
  url.searchParams.set('date', edition);
  const timeout = AbortSignal.timeout(12_000);
  const response = await fetch(url, {
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`Hugging Face Daily Papers returned HTTP ${response.status}.`);
  const feed = feedSchema.safeParse(await response.json());
  if (!feed.success) throw new Error('Could not read the Hugging Face Daily Papers feed.');
  const candidates = new Map<string, SignalWithPeople>();
  const observedAt = new Date().toISOString();
  for (const { paper } of feed.data) {
    const parsed = paperSchema.safeParse(paper);
    if (!parsed.success) continue;
    const { id, title, upvotes, authors, submittedOnDailyAt } = parsed.data;
    const featuredOn = submittedOnDailyAt?.slice(0, 10);
    if (featuredOn !== edition) continue;
    const byline = authors.filter(({ hidden, name }) => !hidden && name.trim());
    const candidate = huggingFacePaperCandidateSchema.safeParse({
      source: 'hugging-face-papers',
      paperId: id,
      title,
      upvotes,
      authors: byline.map(({ name }) => name.trim()),
      featuredOn,
    });
    if (!candidate.success || candidates.has(id)) continue;
    const result = paperResult(candidate.data, observedAt);
    for (const [index, { user, status }] of byline.entries()) {
      if (status === 'claimed_verified' && user) {
        const profile = addProfile(result.people[index], 'hugging-face', `https://huggingface.co/${user.user}`, result.signal.url, url.href);
        if (user._id) profile.accountId = user._id;
      }
    }
    candidates.set(id, result);
  }
  if (feed.data.length && !candidates.size) throw new Error('Could not read the papers for the requested Hugging Face edition.');
  return [...candidates.values()].sort((left, right) =>
    Number(right.signal.extra.upvotes) - Number(left.signal.extra.upvotes));
}

export async function collectHuggingFacePapers(date = huggingFaceToday(), signal?: AbortSignal) {
  return addPreprintAuthors(await readHuggingFaceEdition(date, signal), signal);
}

export async function addHuggingFaceBylines(results: SignalWithPeople[], date: string) {
  if (!results.length) return;
  const byId = new Map(results.map((paper) => [paper.signal.extra.paperId, paper]));
  const edition = await readHuggingFaceEdition(date, AbortSignal.timeout(8_000)).catch(() => []);
  for (const record of edition) {
    const result = byId.get(record.signal.extra.paperId);
    if (!result || !matchRoster(result, record.people.map(({ name }) => name))) continue;
    for (const [index, { links }] of record.people.entries()) {
      for (const link of links ?? []) {
        const profile = addProfile(result.people[index], link.kind, link.url, ...link.evidenceUrls);
        if (link.accountId) profile.accountId = link.accountId;
      }
    }
  }
}
