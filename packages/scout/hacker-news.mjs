import { collectDailyHackerNews } from '@boldcap/scout/hacker-news';

try {
  const candidates = await collectDailyHackerNews();
  console.log(JSON.stringify(candidates, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Could not load Hacker News.');
  process.exitCode = 1;
}
