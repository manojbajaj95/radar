import { filterSchema } from "@boldcap/domain/tags";
import { humanReviewStatusSchema, personStatusSchema } from "@boldcap/domain/person";
import { peopleSortSchema } from "@boldcap/ingestion/people";
import { controlReviews, previewReviews, queueReviews, reviewProgress } from "@boldcap/ingestion/review-batches";
import { z } from "zod";
import { peopleDateRange } from "@/lib/people-filters";
import { getRadarSession } from "@/lib/server/auth";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";
import { reviewSettings } from "@/lib/server/review-settings";

const selection = z.strictObject({
  filters: z.strictObject({
    tags: filterSchema.optional(), status: personStatusSchema.optional(), humanReview: humanReviewStatusSchema.optional(),
    date: z.enum(["all", "today", "week", "month"]),
    sort: peopleSortSchema.optional(),
  }),
  ids: z.union([z.literal("all"), z.array(z.string().min(1).max(400)).min(1).max(25)]),
});
const command = z.union([
  selection.extend({ action: z.literal("preview") }),
  selection.extend({ action: z.literal("start"), digest: z.string().length(64), limit: z.number().int().positive() }),
  z.strictObject({ action: z.enum(["pause", "resume", "retry"]), id: z.number().int().positive() }),
]);

async function handle(request: Request) {
  try {
    assertLocal(request, request.method === "GET" ? "read" : "write");
    const session = await getRadarSession(request.headers);
    if (!session) throw new RequestError("Sign in to Radar.", 401);
    const path = radarDatabasePath();
    const settings = reviewSettings();
    if (request.method === "POST") {
      const input = command.parse(await readJson(request, 20_000));
      if (!settings.enabled && input.action !== "pause") throw new RequestError("Check the review worker, provider keys and limits.", 503);
      if ("filters" in input) {
        const { status, date, humanReview } = input.filters;
        const scope: Parameters<typeof previewReviews>[1] = {
          filters: [status, peopleDateRange(date, new Date()), humanReview, true, input.filters.tags],
          ids: input.ids === "all" ? undefined : input.ids,
        };
        if (input.action === "preview") return Response.json(previewReviews(path, scope));
        if (!queueReviews(path, scope, input.digest, input.limit, session.user.id)) {
          throw new RequestError("The eligible founders changed. Close and preview the selection again.", 409);
        }
      } else {
        controlReviews(path, input.id, input.action);
      }
    }
    return Response.json({ ...settings, ...reviewProgress(path) });
  } catch (error) {
    return failure(error, "Could not access AI reviews. Try again.");
  }
}

export { handle as GET, handle as POST };
