import { decisionsSchema } from "@boldcap/domain/tags";
import { correctTags } from "@boldcap/ingestion/person-tags";
import { z } from "zod";
import { getRadarSession } from "@/lib/server/auth";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";

const edit = z.strictObject({
  personId: z.string().min(1).max(400),
  expected: decisionsSchema,
  overrides: decisionsSchema,
});

export async function POST(request: Request) {
  try {
    assertLocal(request);
    if (!(await getRadarSession(request.headers))) throw new RequestError("Sign in to Radar.", 401);
    const input = edit.parse(await readJson(request, 20000));
    if (!correctTags(radarDatabasePath(), input.personId, input.expected, input.overrides)) {
      throw new RequestError("The profile changed. Reload before editing tags.", 409);
    }
    return Response.json({ overrides: input.overrides });
  } catch (error) {
    return failure(error, "Could not save profile tags.");
  }
}
