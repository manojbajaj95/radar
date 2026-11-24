import { collectGitHubTrending } from './src/sources/github-trending.ts';
import { githubOrigin, trendingArchiveUrl, trendingUrl } from './src/github-trending-candidate.ts';

try {
  const candidates = await collectGitHubTrending(undefined, Infinity);
  console.log(JSON.stringify(candidates.map((candidate) => ({
    ...candidate,
    sourceUrl: trendingUrl,
    historySourceUrl: trendingArchiveUrl,
    repositoryUrl: `${githubOrigin}/${candidate.repository}`,
    profileUrl: `${githubOrigin}/${candidate.login}`,
  })), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load GitHub Trending.');
  process.exitCode = 1;
}
