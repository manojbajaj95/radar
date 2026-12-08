import { queueScoutCollection } from "./scout-worker.ts";

const rollingSources = ["arxiv", "hacker-news", "github-prs", "github-trending"];
const catchUpDays = 3;

export function queueDailyScout(path: string, now = new Date()) {
  for (const source of rollingSources) queueScoutCollection(path, source);

  const day = new Date(now);
  for (let offset = 0; offset < catchUpDays; offset++) {
    day.setUTCDate(day.getUTCDate() - 1);
    queueScoutCollection(path, "hugging-face-papers", day.toISOString().slice(0, 10));
  }
}
