import { z } from 'zod';

export const hackerNewsUrl = 'https://news.ycombinator.com/show';
const hnOrigin = 'https://news.ycombinator.com';

export const hackerNewsCandidateSchema = z.object({
  source: z.literal('hacker-news'),
  kind: z.enum(['Show HN', 'Launch HN']),
  storyId: z.string().regex(/^\d+$/),
  title: z.string().trim().min(1).max(300),
  author: z.string().regex(/^[\w-]{1,40}$/),
  projectUrl: z.url({ protocol: /^https?$/ }).refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password && url.hostname !== 'news.ycombinator.com';
  }),
  postedAt: z.iso.datetime(),
  points: z.number().int().nonnegative(),
  comments: z.number().int().nonnegative(),
});

export type HackerNewsCandidate = z.infer<typeof hackerNewsCandidateSchema>;

export function hackerNewsLinks({ storyId, author }: Pick<HackerNewsCandidate, 'storyId' | 'author'>) {
  return { threadUrl: `${hnOrigin}/item?id=${storyId}`, profileUrl: `${hnOrigin}/user?id=${encodeURIComponent(author)}` };
}
