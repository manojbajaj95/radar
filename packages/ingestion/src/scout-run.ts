import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { signalWithPeopleSchema } from "@boldcap/domain/signal";
import { conferenceDefaultYear, conferenceYearSchema } from "@boldcap/scout/conference-paper-candidate";
import { huggingFacePaperDateSchema } from "@boldcap/scout/hugging-face-paper-candidate";
import { scoutSources } from "@boldcap/scout/source-catalog";
import { trendshiftTopicSchema } from "@boldcap/scout/trendshift-candidate";
import { writeRadarDatabase } from "./database.ts";
import { saveScoutResults } from "./scout-ingestion.ts";

const runCli = promisify(execFile);
const collectionTimeout = 285_000;
const reservationDuration = 300_000;

export class ScoutRunError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function resolveRun(sourceId: string, option?: string) {
  const source = scoutSources.find(({ id }) => id === sourceId);
  if (!source) throw new ScoutRunError("Choose a Scout source.", 400);
  const value = option?.trim() || undefined;
  const utcDate = new Date().toISOString().slice(0, 10);

  switch (source.input) {
    case "date": {
      const date = huggingFacePaperDateSchema.safeParse(value ?? utcDate);
      if (!date.success) throw new ScoutRunError("Enter an edition date in YYYY-MM-DD format.", 400);
      return { source, key: date.data, option: date.data };
    }
    case "year": {
      const year = conferenceYearSchema.safeParse(value ?? conferenceDefaultYear(source.id));
      if (!year.success) throw new ScoutRunError("Enter a conference year between 2000 and 2099.", 400);
      return { source, key: year.data, option: year.data };
    }
    case "topic": {
      const topic = trendshiftTopicSchema.safeParse(value);
      if (!topic.success) throw new ScoutRunError("Enter a Trendshift topic slug, such as ai-infrastructure.", 400);
      return { source, key: `${utcDate}/${topic.data}`, option: topic.data };
    }
    case "none":
      if (value) throw new ScoutRunError("This source has no run options.", 400);
      return { source, key: utcDate };
  }
}

export async function collectScoutRun(run: ReturnType<typeof resolveRun>, cwd: string, signal?: AbortSignal) {
  const { source, option } = run;
  let stdout: string;
  try {
    ({ stdout } = await runCli("yarn", ["workspace", "@boldcap/scout", source.id, ...(option ? [option] : [])], {
      cwd,
      encoding: "utf8",
      timeout: collectionTimeout,
      maxBuffer: 64 * 1024 * 1024,
      signal,
      env: {
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        COREPACK_HOME: process.env.COREPACK_HOME,
        NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS,
        GITHUB_TOKEN: source.id === "github-prs" || source.id === "trendshift" ? process.env.GITHUB_TOKEN : undefined,
        YARN_ENABLE_COLORS: "0",
      },
    }));
  } catch (error) {
    if (error instanceof Error && "stderr" in error && typeof error.stderr === "string" && error.stderr.includes("GitHub API rate limit reached")) {
      throw new ScoutRunError("GitHub’s API rate limit was reached. Wait for it to reset or configure GITHUB_TOKEN locally.", 429);
    }
    if (error instanceof Error && "killed" in error && error.killed === true) {
      throw new ScoutRunError(`${source.name} did not finish in time. Try again.`, 504);
    }
    throw new ScoutRunError(`${source.name} could not be collected. Check the source connection and try again.`, 502);
  }

  let rawResults: unknown;
  try {
    rawResults = JSON.parse(stdout);
  } catch {
    throw new ScoutRunError(`${source.name} returned unreadable Scout output.`, 502);
  }
  const results = signalWithPeopleSchema.array().safeParse(rawResults);
  if (!results.success || results.data.some(({ signal }) =>
    signal.source !== source.id ||
    (source.input === "date" && signal.extra.featuredOn !== option) ||
    (source.input === "year" && signal.extra.year !== option)
  )) {
    throw new ScoutRunError(`${source.name} returned invalid Scout results.`, 502);
  }
  return results.data;
}

export async function runAndIngestScout(path: string, cwd: string, sourceId: string, option?: string, signal?: AbortSignal) {
  const run = resolveRun(sourceId, option);
  const { source, key } = run;
  const attemptId = randomUUID();
  const reservation = writeRadarDatabase(path, (db) => {
    const now = Date.now();
    const claim = db.prepare(`
      INSERT INTO scout_runs (source, run_key, attempt_id, expires_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (source, run_key) DO UPDATE SET
        attempt_id = excluded.attempt_id, expires_at = excluded.expires_at
      WHERE completed_at IS NULL AND expires_at <= ?
    `).run(source.id, key, attemptId, now + reservationDuration, now);
    if (claim.changes) return "reserved";
    const row = db.prepare("SELECT completed_at FROM scout_runs WHERE source = ? AND run_key = ?").get(source.id, key);
    return row?.completed_at ? "already-ingested" : "in-progress";
  });
  const identity = { source: source.id, runKey: key };
  if (reservation === "already-ingested") {
    return { ...identity, status: reservation, message: `Already ingested ${source.name} for ${key}.` };
  }
  if (reservation === "in-progress") {
    return { ...identity, status: reservation, message: `${source.name} is already running for ${key}.` };
  }

  let completed = false;
  try {
    const results = await collectScoutRun(run, cwd, signal);
    signal?.throwIfAborted();
    // Dated editions can be empty before publication. Leave them eligible for a later run.
    const unpublished = results.length === 0 && (source.input === "date" || source.input === "year");
    if (unpublished) {
      return { ...identity, status: "empty" as const, message: `${source.name} returned no signals for ${key}.` };
    }
    const report = writeRadarDatabase(path, (db) => {
      const finished = db.prepare(`
        UPDATE scout_runs SET completed_at = ?, attempt_id = NULL, expires_at = NULL
        WHERE source = ? AND run_key = ? AND attempt_id = ?
      `).run(new Date().toISOString(), source.id, key, attemptId);
      if (!finished.changes) throw new ScoutRunError("This Scout run expired. Try again.", 409);
      return saveScoutResults(db, results);
    });
    completed = true;
    return { ...identity, status: "ingested" as const, ...report };
  } finally {
    if (!completed) {
      try {
        writeRadarDatabase(path, (db) => {
          db.prepare("DELETE FROM scout_runs WHERE source = ? AND run_key = ? AND attempt_id = ?")
            .run(source.id, key, attemptId);
        });
      } catch {
        // The reservation expires if SQLite is unavailable during cleanup.
      }
    }
  }
}
