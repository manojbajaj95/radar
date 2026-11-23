import { z } from "zod";

const githubLogin = /^[a-z\d](?:[a-z\d-]{0,38})$/i;
const githubRepository = /^[a-z\d][a-z\d-]{0,38}\/(?!\.{1,2}$)[\w.-]{1,100}$/i;

export const githubOrigin = "https://github.com";
export const trendingUrl = `${githubOrigin}/trending?since=daily`;
export const trendingArchiveUrl = "https://gitstock.org/docs/trending";

export const githubTrendingCandidateSchema = z.object({
  login: z.string().regex(githubLogin),
  repository: z.string().regex(githubRepository),
  starsToday: z.number().int().nonnegative(),
  observedAt: z.iso.datetime(),
  historyFrom: z.iso.date().optional(),
});

export type GitHubTrendingCandidate = z.infer<typeof githubTrendingCandidateSchema>;

export function githubTrendingSignal({ login, repository, starsToday, observedAt, historyFrom }: GitHubTrendingCandidate) {
  const signal = `GitHub Trending listed @${login} under “Built by” for ${repository}, with ${starsToday.toLocaleString("en-US")} stars today when checked on ${observedAt.slice(0, 10)} UTC.`;
  return historyFrom ? `${signal} First recorded appearance on the all-language daily list, checking archived dates since ${historyFrom}.` : signal;
}
