import { FounderReviewConflict, saveFounderReview } from "@boldcap/ingestion/founder-reviews";
import { z } from "zod";

import { radarDatabasePath } from "@/lib/server/radar-database";
import { founderReviewPerson, localReviewer, radarApprovalSchema } from "@/lib/server/radar-review";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";
import { open } from "@/lib/server/review-token";

export const runtime = "nodejs";

const approvalInput = z.strictObject({ token: z.string().min(1).max(200_000) });

export async function POST(request: Request) {
  try {
    assertLocal(request);
    const { token } = approvalInput.parse(await readJson(request, 210_000));
    const approval = radarApprovalSchema.parse(await open<unknown>(token, localReviewer, "radar-review"));
    const subject = approval.profile.researchBrief
      ? { existingPersonOnly: true as const }
      : founderReviewPerson(approval.profile);
    const saved = saveFounderReview(radarDatabasePath(), {
      ...approval,
      ...subject,
      profileJson: JSON.stringify(approval.profile),
      approvedAt: new Date().toISOString(),
      approvedBy: localReviewer,
    });
    return Response.json({ ...saved, personUrl: `/people?person=${encodeURIComponent(saved.id)}` });
  } catch (error) {
    return failure(
      error instanceof FounderReviewConflict ? new RequestError(error.message, 409) : error,
      "Radar could not save the review. Check the local database and retry the same approval.",
    );
  }
}
