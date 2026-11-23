import { z } from 'zod';
import { githubTrendingCandidateSchema, githubTrendingSignal } from '@boldcap/scout/github-trending-candidate';
import { hackerNewsCandidateSchema, type HackerNewsCandidate } from '@boldcap/scout/hacker-news-candidate';
import { trendshiftCandidateSchema, type TrendshiftCandidate } from '@boldcap/scout/trendshift-candidate';

export { githubOrigin, trendingUrl, trendingArchiveUrl } from '@boldcap/scout/github-trending-candidate';
export { hackerNewsLinks, hackerNewsUrl } from '@boldcap/scout/hacker-news-candidate';
export { trendshiftRepositoryUrl, trendshiftTopicsUrl, trendshiftTopicUrl } from '@boldcap/scout/trendshift-candidate';

export const scoutCandidateSchema = z.union([hackerNewsCandidateSchema, trendshiftCandidateSchema, githubTrendingCandidateSchema]);
export type ScoutCandidate = z.infer<typeof scoutCandidateSchema>;

export function isHackerNews(candidate: ScoutCandidate): candidate is HackerNewsCandidate {
  return 'source' in candidate && candidate.source === 'hacker-news';
}

export function isTrendshift(candidate: ScoutCandidate): candidate is TrendshiftCandidate {
  return 'source' in candidate && candidate.source === 'trendshift';
}

export function scoutSignal(candidate: ScoutCandidate) {
  if (isHackerNews(candidate)) {
    const { title, author, postedAt } = candidate;
    return `@${author} submitted “${title}” on ${postedAt.slice(0, 10)} UTC.`;
  }
  if (isTrendshift(candidate)) {
    return `Trendshift listed ${candidate.repository} under “${candidate.topic}” when checked on ${candidate.observedAt.slice(0, 10)} UTC.`;
  }
  return githubTrendingSignal(candidate);
}
