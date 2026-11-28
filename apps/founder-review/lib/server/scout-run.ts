import { runAndIngestScout, ScoutRunError } from "@boldcap/ingestion/scout-run";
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
    return await runAndIngestScout(radarDatabasePath(), process.cwd(), input.data.source, input.data.option, request.signal);
  } catch (error) {
    if (error instanceof ScoutRunError) throw new RequestError(error.message, error.status);
    throw new RequestError("Radar could not save this run. Check the configured database and try again.", 500);
  }
}
