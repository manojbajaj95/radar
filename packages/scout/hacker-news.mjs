import { hackerNewsLinks } from '@boldcap/scout/hacker-news-candidate';
import { collectHackerNews } from '@boldcap/scout/hacker-news';

try {
  const candidates = await collectHackerNews();
  console.log(JSON.stringify(candidates.map((candidate) => ({ ...candidate, ...hackerNewsLinks(candidate) })), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load Hacker News.');
  process.exitCode = 1;
}
