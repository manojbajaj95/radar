import { productFeedbackAction } from "@boldcap/domain/product-feedback";
import { updateProductFeedback } from "@boldcap/ingestion/product-feedback";

import { getRadarSession } from "@/lib/server/auth";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertLocal(request);
    const session = await getRadarSession(request.headers);
    if (!session) throw new RequestError("Sign in to Radar.", 401);
    const input = productFeedbackAction.safeParse(await readJson(request, 40_000));
    if (!input.success) throw new RequestError("Enter valid feedback and try again.");
    const result = updateProductFeedback(radarDatabasePath(), input.data, session.user);
    if (result === "missing") throw new RequestError("This feedback is no longer on the board.", 404);
    if (result === "conflict") throw new RequestError("Someone moved this feedback. Check its current status and try again.", 409);
    return Response.json({ saved: true });
  } catch (error) {
    return failure(error, "Radar could not save the change. Try again.");
  }
}
