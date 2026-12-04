import { PersonResearchError } from "@boldcap/ingestion/person-research";
import { z } from "zod";

import { runProfileResearch } from "@/lib/server/profile-research-run";
import { researchReviewId } from "@/lib/server/profile-research";
import { radarD1 } from "@/lib/server/radar-d1";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";

export const runtime = "nodejs";
export const maxDuration = 180;

const inputSchema = z.strictObject({
  requestId: z.uuid(),
  text: z.string().trim().max(12_000),
  personId: z.string().trim().min(1).max(140).optional(),
  clarification: z.string().trim().min(1).max(4000).optional(),
}).refine(({ text, personId }) => !!text || !!personId);

export async function POST(request: Request) {
  try {
    assertLocal(request);
    const { requestId, ...input } = inputSchema.parse(await readJson(request, 100_000));
    const reviewId = researchReviewId(requestId, input);
    return Response.json(await runProfileResearch(await radarD1() ?? radarDatabasePath(), { ...input, reviewId }, request.signal));
  } catch (error) {
    return failure(
      error instanceof PersonResearchError ? new RequestError(error.message, error.status) : error,
      "The research could not finish. Try again.",
    );
  }
}
