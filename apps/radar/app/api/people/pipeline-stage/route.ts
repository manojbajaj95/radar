import { humanReviewFeedbackMaxLength, personStatusSchema } from "@boldcap/domain/person";
import { recordHumanPipelineStage } from "@boldcap/ingestion/people";
import { z } from "zod";

import { getRadarSession } from "@/lib/server/auth";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";

export const runtime = "nodejs";

const stageInput = z.strictObject({
  personId: z.string().min(1).max(400),
  stage: personStatusSchema,
  expectedStage: personStatusSchema,
  expectedChangeId: z.number().int().positive().nullable(),
  feedback: z.string().trim().min(1).max(humanReviewFeedbackMaxLength),
});

export async function POST(request: Request) {
  try {
    assertLocal(request);
    const session = await getRadarSession(request.headers);
    if (!session) throw new RequestError("Sign in to Radar.", 401);
    const input = stageInput.parse(await readJson(request, 10_000));
    const result = recordHumanPipelineStage(radarDatabasePath(), {
      ...input,
      reviewerId: session.user.id,
      reviewerName: session.user.name,
    });
    if (result === "missing") throw new RequestError("This person could not be found.", 404);
    if (result === "conflict") throw new RequestError("The pipeline stage changed. Reopen the profile and try again.", 409);
    return Response.json({ stage: input.stage, reviewStatus: "seen" });
  } catch (error) {
    return failure(error, "Radar could not save the pipeline stage. Try again.");
  }
}
