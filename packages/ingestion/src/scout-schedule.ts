import { readRadarDatabase } from "./database.ts";
import { queueScoutCollection } from "./scout-worker.ts";

const rollingSources = ["arxiv", "hacker-news", "github-prs", "github-trending"];
const editionSource = "hugging-face-papers";
const catchUpDays = 3;

export function readScoutRunTiming(path: string, schedulingEnabled: boolean, now = new Date()) {
  const lastCompleted = readRadarDatabase(path, (db, version) => {
    const runs = new Map<string, { time: string; queued: boolean }>();
    if (version >= 4) for (const row of db.prepare(`
      SELECT source, MAX(completed_at) AS completed_at
      FROM scout_runs WHERE completed_at IS NOT NULL GROUP BY source
    `).all()) {
      runs.set(String(row.source), { time: String(row.completed_at), queued: false });
    }
    if (version >= 9) for (const row of db.prepare(`
      SELECT source, completed_at, created_at FROM (
        SELECT json_extract(input_json, '$.source') AS source,
          json_extract(result_json, '$.completedAt') AS completed_at, created_at,
          ROW_NUMBER() OVER (PARTITION BY json_extract(input_json, '$.source')
            ORDER BY COALESCE(json_extract(result_json, '$.completedAt'), strftime('%Y-%m-%dT%H:%M:%fZ', created_at / 1000.0, 'unixepoch')) DESC) AS newest
        FROM scout_jobs WHERE kind = 'collect_source' AND status = 'completed'
          AND json_extract(result_json, '$.alreadyCollected') IS NULL
      ) WHERE newest = 1
    `).all()) {
      const source = String(row.source);
      const queued = typeof row.completed_at !== "string";
      const time = typeof row.completed_at === "string" ? row.completed_at : new Date(Number(row.created_at)).toISOString();
      const previous = runs.get(source);
      if (!previous || time > previous.time) runs.set(source, { time, queued });
    }
    return runs;
  });
  return {
    lastCompleted: lastCompleted ?? new Map(),
    dailySources: new Set([...rollingSources, editionSource]),
    nextDailyRun: schedulingEnabled
      ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString()
      : null,
  };
}

export function queueDailyScout(path: string, now = new Date()) {
  for (const source of rollingSources) queueScoutCollection(path, source);

  const day = new Date(now);
  for (let offset = 0; offset < catchUpDays; offset++) {
    day.setUTCDate(day.getUTCDate() - 1);
    queueScoutCollection(path, editionSource, day.toISOString().slice(0, 10));
  }
}
