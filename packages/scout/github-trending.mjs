import { collectGitHubTrending } from './src/sources/github-trending.ts';

try {
  const candidates = await collectGitHubTrending(undefined, Infinity, process.env.GITHUB_TOKEN);
  console.log(JSON.stringify(candidates, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load GitHub Trending.');
  process.exitCode = 1;
}
