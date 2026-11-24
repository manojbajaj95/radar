import { hackerNewsLinks } from '@boldcap/scout/hacker-news-candidate';
import { collectDailyHackerNews } from '@boldcap/scout/hacker-news';

try {
  const candidates = await collectDailyHackerNews();
  console.log(JSON.stringify(candidates.map((candidate) => {
    const links = hackerNewsLinks(candidate);
    return { ...candidate, ...links, sourceUrl: links.threadUrl };
  }), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load Hacker News.');
  process.exitCode = 1;
}
