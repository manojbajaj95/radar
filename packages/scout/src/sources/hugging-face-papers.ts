import { z } from 'zod';
import {
  huggingFacePaperCandidateSchema, huggingFacePaperDateSchema, huggingFaceToday, type HuggingFacePaperCandidate,
} from '@boldcap/scout/hugging-face-paper-candidate';
import { paperResult } from '@boldcap/scout/result';

const dailyPapersApi = 'https://huggingface.co/api/daily_papers';
const feedSchema = z.array(z.object({ paper: z.unknown() }));
const paperSchema = z.object({
  id: z.string(),
  title: z.string(),
  submittedOnDailyAt: z.iso.datetime().nullish(),
  upvotes: z.number(),
  authors: z.array(z.object({ name: z.string(), hidden: z.boolean().optional() })),
});

export async function collectHuggingFacePapers(date = huggingFaceToday(), signal?: AbortSignal) {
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
  const candidates = new Map<string, HuggingFacePaperCandidate>();
  for (const { paper } of feed.data) {
    const parsed = paperSchema.safeParse(paper);
    if (!parsed.success) continue;
    const { id, title, upvotes, authors, submittedOnDailyAt } = parsed.data;
    const featuredOn = submittedOnDailyAt?.slice(0, 10);
    if (featuredOn !== edition) continue;
    const candidate = huggingFacePaperCandidateSchema.safeParse({
      source: 'hugging-face-papers',
      paperId: id,
      title,
      upvotes,
      authors: authors.filter(({ hidden }) => !hidden).map(({ name }) => name.trim()).filter(Boolean),
      featuredOn,
    });
    if (candidate.success && !candidates.has(id)) candidates.set(id, candidate.data);
  }
  if (feed.data.length && !candidates.size) throw new Error('Could not read the papers for the requested Hugging Face edition.');
  const observedAt = new Date().toISOString();
  return [...candidates.values()].sort((left, right) => right.upvotes - left.upvotes)
    .map((paper) => paperResult(paper, observedAt));
}
