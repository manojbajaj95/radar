import { scoutPaused } from "@boldcap/scout/source-catalog";
import { arxivCategories, arxivCategorySchema, conferenceSourceSchema, conferenceYearSchema, huggingFacePaperDateSchema } from "@boldcap/scout";
import { collectArxiv } from "@boldcap/scout/arxiv";
import { collectConferencePapers } from "@boldcap/scout/conference-papers";
import { collectGitHubTrending } from "@boldcap/scout/github-trending";
import { collectHuggingFacePapers } from "@boldcap/scout/hugging-face-papers";
import { collectTrendshift } from "@boldcap/scout/trendshift";

import { assertLocal, failure, RequestError } from "@/lib/server/request";
import { runScout, scoutRunStatus } from "@/lib/server/scout-run";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    assertLocal(request);
    return Response.json(await runScout(request), { status: 202 });
  } catch (error) {
    return failure(error, "Could not run Scout. Try again.");
  }
}

export async function GET(request: Request) {
  try {
    assertLocal(request, "read");
    const parameters = new URL(request.url).searchParams;
    const jobId = parameters.get("job");
    if (jobId !== null) return Response.json(scoutRunStatus(jobId), { headers: { "Cache-Control": "no-store" } });
    const source = parameters.get("source") ?? "github-trending";
    if (scoutPaused(source)) throw new RequestError("This Scout source is paused.");
    if (source === "arxiv") {
      const categories = parameters.getAll("category");
      const selected = categories.length ? arxivCategorySchema.array().max(arxivCategories.length).safeParse(categories) : undefined;
      if (selected && !selected.success) throw new RequestError("Choose valid arXiv categories.");
      return Response.json(await collectArxiv(selected?.data));
    }
    if (source === "hugging-face-papers") {
      const date = parameters.get("date") ?? undefined;
      if (date !== undefined && !huggingFacePaperDateSchema.safeParse(date).success) {
        throw new RequestError("Choose a valid edition date in YYYY-MM-DD format.");
      }
      return Response.json({ results: await collectHuggingFacePapers(date, request.signal) });
    }
    const conference = conferenceSourceSchema.safeParse(source);
    if (conference.success) {
      const year = parameters.get("year") ?? undefined;
      if (year !== undefined && !conferenceYearSchema.safeParse(year).success) {
        throw new RequestError("Choose a four-digit conference year.");
      }
      return Response.json({ results: await collectConferencePapers(conference.data, year, request.signal) });
    }
    if (source === "trendshift") return Response.json({ results: await collectTrendshift(parameters.get("topic") ?? "", request.signal, 5, process.env.GITHUB_TOKEN) });
    if (source === "github-trending") return Response.json({ results: await collectGitHubTrending(request.signal, 5, process.env.GITHUB_TOKEN) });
    throw new RequestError("Choose a Scout source.");
  } catch (error) {
    return failure(error, "Could not load this Scout source. Try again.");
  }
}
