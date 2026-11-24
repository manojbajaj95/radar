import { signalWithPeopleSchema } from "@boldcap/domain/signal";
import { ingestScoutResults } from "@boldcap/ingestion/scout-ingestion";
import { conferenceYearSchema } from "@boldcap/scout/conference-paper-candidate";
import { huggingFacePaperDateSchema } from "@boldcap/scout/hugging-face-paper-candidate";
import { scoutSources } from "@boldcap/scout/source-catalog";
import { trendshiftTopicSchema } from "@boldcap/scout/trendshift-candidate";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";

import { radarDatabasePath } from "@/lib/server/radar-database";
import { readJson, RequestError } from "@/lib/server/request";

const runInput = z.strictObject({
  source: z.string(),
  option: z.string().trim().max(80).optional(),
});
const runCli = promisify(execFile);

export async function runScout(request: Request) {
  const input = runInput.safeParse(await readJson(request, 1024));
  if (!input.success) throw new RequestError("Choose a Scout source and enter a valid option.");
  const source = scoutSources.find(({ id }) => id === input.data.source);
  if (!source) throw new RequestError("Choose a Scout source.");

  const option = input.data.option || undefined;
  if (source.input === "date" && option && !huggingFacePaperDateSchema.safeParse(option).success) {
    throw new RequestError("Enter an edition date in YYYY-MM-DD format.");
  }
  if (source.input === "year" && option && !conferenceYearSchema.safeParse(option).success) {
    throw new RequestError("Enter a conference year between 2000 and 2099.");
  }
  if (source.input === "topic" && !trendshiftTopicSchema.safeParse(option).success) {
    throw new RequestError("Enter a Trendshift topic slug, such as ai-infrastructure.");
  }
  if (source.input === "none" && option) throw new RequestError("This source has no run options.");

  let stdout: string;
  try {
    ({ stdout } = await runCli("yarn", ["workspace", "@boldcap/scout", source.id, ...(option ? [option] : [])], {
      encoding: "utf8",
      timeout: 285_000,
      maxBuffer: 64 * 1024 * 1024,
      signal: request.signal,
      env: {
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        COREPACK_HOME: process.env.COREPACK_HOME,
        NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS,
        GITHUB_TOKEN: source.id === "github-prs" ? process.env.GITHUB_TOKEN : undefined,
        YARN_ENABLE_COLORS: "0",
      },
    }));
  } catch (error) {
    if (error instanceof Error && "stderr" in error && typeof error.stderr === "string" && error.stderr.includes("GitHub API rate limit reached")) {
      throw new RequestError("GitHub’s API rate limit was reached. Wait for it to reset or configure GITHUB_TOKEN locally.", 429);
    }
    if (error instanceof Error && "killed" in error && error.killed === true) {
      throw new RequestError(`${source.name} did not finish in time. Try again.`, 504);
    }
    throw new RequestError(`${source.name} could not be collected. Check the source connection and try again.`, 502);
  }

  let rawResults: unknown;
  try {
    rawResults = JSON.parse(stdout);
  } catch {
    throw new RequestError(`${source.name} returned unreadable Scout output.`, 502);
  }
  const results = signalWithPeopleSchema.array().safeParse(rawResults);
  if (!results.success || results.data.some(({ signal }) => signal.source !== source.id)) {
    throw new RequestError(`${source.name} returned invalid Scout results.`, 502);
  }
  request.signal.throwIfAborted();

  try {
    return ingestScoutResults(radarDatabasePath(), results.data);
  } catch {
    throw new RequestError("Scout finished collecting. Radar could not save the results to SQLite. Check the configured database and try again.", 500);
  }
}
