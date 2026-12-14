import { readPersonProfile } from "@boldcap/ingestion/people";
import { z } from "zod";

import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, RequestError } from "@/lib/server/request";

export const runtime = "nodejs";

const personIdSchema = z.string().trim().min(1).max(140);

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    assertLocal(request, "read");
    const personId = personIdSchema.parse((await params).id);
    const reviewId = z.uuid().safeParse(new URL(request.url).searchParams.get("review")).data;
    const path = radarDatabasePath();
    const reviewed = reviewId ? readPersonProfile(path, personId, reviewId) : null;
    const profile = reviewed?.researchBrief ? reviewed : readPersonProfile(path, personId);
    if (!profile) throw new RequestError("This person could not be found in the current Radar database.", 404);
    return Response.json({ profile }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error, "Person profile is unavailable.");
  }
}
