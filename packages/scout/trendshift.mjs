import { collectTrendshift } from '@boldcap/scout/trendshift';

try {
  const topic = process.argv[2];
  if (!topic) throw new Error('Supply a Trendshift topic slug, for example llm-inference.');
  const candidates = await collectTrendshift(topic, undefined, Infinity, process.env.GITHUB_TOKEN);
  console.log(JSON.stringify(candidates, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load Trendshift.');
  process.exitCode = 1;
}
