import { searchRadarPeople } from "@boldcap/ingestion/people";

import { peopleQuerySchema, type PeopleSearchResponse } from "@/lib/people-search";
import { searchPublicPeople } from "@/lib/server/people-search";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure } from "@/lib/server/request";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    assertLocal(request, "read");
    const params = new URL(request.url).searchParams;
    const query = peopleQuerySchema.parse(params.get("q"));
    const people = searchRadarPeople(radarDatabasePath(), query, 20);
    const result: PeopleSearchResponse = { people };
    if (!people.length && params.get("fallback") === "exa") {
      result.publicPeople = await searchPublicPeople(query, request.signal);
    }
    return Response.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error, "People search is unavailable.");
  }
}
