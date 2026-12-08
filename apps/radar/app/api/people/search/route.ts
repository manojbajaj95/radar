import { searchRadarPeople } from "@boldcap/ingestion/people";
import { z } from "zod";

import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure } from "@/lib/server/request";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    assertLocal(request, "read");
    const query = z.string().trim().min(1).max(400).parse(new URL(request.url).searchParams.get("q"));
    const people = searchRadarPeople(radarDatabasePath(), query, 20);
    return Response.json({ people }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error, "People search is unavailable.");
  }
}
