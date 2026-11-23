import { z } from 'zod';

const trendshiftOrigin = 'https://trendshift.io';
export const trendshiftTopicsUrl = `${trendshiftOrigin}/topics`;
export const trendshiftTopicSchema = z.string().trim().toLowerCase().regex(/^[a-z\d]+(?:-[a-z\d]+)*$/).max(80);
export const trendshiftCandidateSchema = z.object({
  source: z.literal('trendshift'),
  repository: z.string().regex(/^[a-z\d][a-z\d-]{0,38}\/(?!\.{1,2}$)[\w.-]{1,100}$/i),
  repositoryId: z.string().regex(/^\d+$/),
  topic: trendshiftTopicSchema,
  observedAt: z.iso.datetime(),
});

export type TrendshiftCandidate = z.infer<typeof trendshiftCandidateSchema>;

export function trendshiftTopicUrl(topic: string) {
  return `${trendshiftTopicsUrl}/${trendshiftTopicSchema.parse(topic)}`;
}

export function trendshiftRepositoryUrl({ repositoryId }: TrendshiftCandidate) {
  return `${trendshiftOrigin}/repositories/${repositoryId}`;
}
