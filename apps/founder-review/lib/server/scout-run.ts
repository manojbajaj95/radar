import { readScoutCollectionJob } from "@boldcap/ingestion/scout-jobs";
import { ScoutRunError } from "@boldcap/ingestion/scout-run";
import { queueScoutCollection } from "@boldcap/ingestion/scout-worker";
import { z } from "zod";

import { radarDatabasePath } from "@/lib/server/radar-database";
import { readJson, RequestError } from "@/lib/server/request";

const runInput = z.strictObject({
  source: z.string(),
  option: z.string().trim().max(80).optional(),
});

export async function runScout(request: Request) {
  const input = runInput.safeParse(await readJson(request, 1024));
  if (!input.success) throw new RequestError("Choose a Scout source and enter a valid option.");

  try {
    return queueScoutCollection(radarDatabasePath(), input.data.source, input.data.option, true);
  } catch (error) {
    if (error instanceof ScoutRunError) throw new RequestError(error.message, error.status);
    throw new RequestError("Radar could not save this run. Check the configured database and try again.", 500);
  }
}

export function scoutRunStatus(jobId: string) {
  if (!z.uuid().safeParse(jobId).success) throw new RequestError("Invalid Scout job ID.");
  const job = readScoutCollectionJob(radarDatabasePath(), jobId);
  if (!job) throw new RequestError("Scout job not found.", 404);
  return job;
}
