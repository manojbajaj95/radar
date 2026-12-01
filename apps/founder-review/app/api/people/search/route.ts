import { searchRadarPeople } from "@boldcap/ingestion/people";
import { z } from "zod";

import { radarDatabasePath } from "@/lib/server/radar-database";
import { searchD1People } from "@/lib/server/d1-people-search";
import { assertLocal, failure } from "@/lib/server/request";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    assertLocal(request, true);
    const query = z.string().trim().min(1).max(400).parse(new URL(request.url).searchParams.get("q"));
    const directory = process.env.RADAR_D1_PREVIEW_DIR;
    const people = directory ? await searchD1Preview(directory, query) : searchRadarPeople(radarDatabasePath(), query, 20);
    return Response.json({ people }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return failure(error, "People search is unavailable.");
  }
}

async function searchD1Preview(directory: string, query: string) {
  const { d1PreviewDatabase } = await import("@/lib/server/d1-preview");
  return searchD1People(await d1PreviewDatabase(directory), query);
}
