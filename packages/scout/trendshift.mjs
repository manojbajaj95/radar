import { githubOrigin } from '@boldcap/scout/github-trending-candidate';
import { trendshiftRepositoryUrl, trendshiftTopicUrl } from '@boldcap/scout/trendshift-candidate';
import { collectTrendshift } from '@boldcap/scout/trendshift';

try {
  const topic = process.argv[2];
  if (!topic) throw new Error('Supply a Trendshift topic slug, for example llm-inference.');
  const candidates = await collectTrendshift(topic, undefined, Infinity);
  console.log(JSON.stringify(candidates.map((candidate) => ({
    ...candidate,
    topicUrl: trendshiftTopicUrl(candidate.topic),
    sourceUrl: trendshiftRepositoryUrl(candidate),
    repositoryUrl: `${githubOrigin}/${candidate.repository}`,
  })), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load Trendshift.');
  process.exitCode = 1;
}
