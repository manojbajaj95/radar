import { collectGitHubPullRequests } from '@boldcap/scout/github-prs';

try {
  const candidates = await collectGitHubPullRequests(process.env.GITHUB_TOKEN);
  console.log(JSON.stringify(candidates, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load GitHub pull requests.');
  process.exitCode = 1;
}
