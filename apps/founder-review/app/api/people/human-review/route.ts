import { humanReviewFeedbackMaxLength, humanReviewStatusSchema } from "@boldcap/domain/person";
import { recordHumanReview } from "@boldcap/ingestion/people";
import { z } from "zod";

import { getRadarSession } from "@/lib/server/auth";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";

export const runtime = "nodejs";

const reviewInput = z.strictObject({
  personId: z.string().min(1).max(400),
  status: humanReviewStatusSchema,
  expectedReviewId: z.number().int().positive().nullable(),
  feedback: z.string().trim().min(1).max(humanReviewFeedbackMaxLength),
});

export async function POST(request: Request) {
  try {
    assertLocal(request);
    const session = await getRadarSession(request.headers);
    if (!session) throw new RequestError("Sign in to Radar.", 401);
    const input = reviewInput.parse(await readJson(request, 10_000));
    const result = recordHumanReview(radarDatabasePath(), {
      ...input,
      reviewerId: session.user.id,
      reviewerName: session.user.name,
    });
    if (result === "missing") throw new RequestError("This person could not be found.", 404);
    if (result === "conflict") throw new RequestError("The review status changed. Reload the profile before submitting again.", 409);
    return Response.json({ status: input.status });
  } catch (error) {
    return failure(error, "Radar could not save the human review. Try again.");
  }
}
