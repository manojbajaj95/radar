import { searchRadarPeople } from "@boldcap/ingestion/people";
import { z } from "zod";

import { radarDatabasePath } from "@/lib/server/radar-database";
import { radarD1 } from "@/lib/server/radar-d1";
import { searchD1People } from "@/lib/server/d1-people-search";
import { assertLocal, failure } from "@/lib/server/request";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    assertLocal(request, true);
    const query = z.string().trim().min(1).max(400).parse(new URL(request.url).searchParams.get("q"));
    const db = await radarD1();
    const people = db ? await searchD1People(db, query) : searchRadarPeople(radarDatabasePath(), query, 20);
    return Response.json({ people }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error, "People search is unavailable.");
  }
}
