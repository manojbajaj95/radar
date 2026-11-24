import { arxivCategories, arxivCategorySchema, conferenceYearSchema, huggingFacePaperDateSchema } from "@boldcap/scout";
import { collectArxiv } from "@boldcap/scout/arxiv";
import { collectConferencePapers } from "@boldcap/scout/conference-papers";
import { collectGitHubTrending } from "@boldcap/scout/github-trending";
import { collectHackerNews } from "@boldcap/scout/hacker-news";
import { collectHuggingFacePapers } from "@boldcap/scout/hugging-face-papers";
import { collectTrendshift } from "@boldcap/scout/trendshift";

import { assertLocal, failure, RequestError } from "@/lib/server/request";
import { runScout } from "@/lib/server/scout-run";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request) {
  try {
    assertLocal(request);
    return Response.json(await runScout(request));
  } catch (error) {
    return failure(error, "Could not run Scout. Try again.");
  }
}

export async function GET(request: Request) {
  try {
    assertLocal(request, true);
    const parameters = new URL(request.url).searchParams;
    const source = parameters.get("source") ?? "github-trending";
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
    if (source === "icml" || source === "neurips") {
      const year = parameters.get("year") ?? undefined;
      if (year !== undefined && !conferenceYearSchema.safeParse(year).success) {
        throw new RequestError("Choose a four-digit conference year.");
      }
      return Response.json({ results: await collectConferencePapers(source, year, request.signal) });
    }
    if (source === "hacker-news") return Response.json({ results: await collectHackerNews(request.signal) });
    if (source === "trendshift") return Response.json({ results: await collectTrendshift(parameters.get("topic") ?? "", request.signal) });
    if (source === "github-trending") return Response.json({ results: await collectGitHubTrending(request.signal) });
    throw new RequestError("Choose arXiv, Hugging Face Daily Papers, ICML, NeurIPS, Hacker News, Trendshift, or GitHub Trending.");
  } catch (error) {
    return failure(error, "Could not load this Scout source. Try again.");
  }
}
