import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { signalWithPeopleSchema } from "@boldcap/domain/signal";
import { conferenceDefaultYear, conferenceYearSchema } from "@boldcap/scout/conference-paper-candidate";
import { huggingFacePaperDateSchema } from "@boldcap/scout/hugging-face-paper-candidate";
import { scoutSources } from "@boldcap/scout/source-catalog";
import { trendshiftTopicSchema } from "@boldcap/scout/trendshift-candidate";

const runCli = promisify(execFile);
const collectionTimeout = 285_000;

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
        GITHUB_TOKEN: source.id === "github-prs" || source.id === "github-trending" || source.id === "trendshift" ? process.env.GITHUB_TOKEN : undefined,
        YARN_ENABLE_COLORS: "0",
      },
    }));
  } catch (error) {
    if (error instanceof Error && "stderr" in error && typeof error.stderr === "string" && (error.stderr.includes("GitHub API rate limit reached") || error.stderr.includes("No GitHub contributors were available"))) {
      throw new ScoutRunError("GitHub data was unavailable. Check API access, quota and GITHUB_TOKEN.", 429);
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
