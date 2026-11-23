import { arxivCategorySchema, huggingFacePaperDateSchema } from "@boldcap/scout";
import { collectArxiv } from "@boldcap/scout/arxiv";
import { collectGitHubTrending } from "@boldcap/scout/github-trending";
import { collectHackerNews } from "@boldcap/scout/hacker-news";
import { collectHuggingFacePapers } from "@boldcap/scout/hugging-face-papers";
import { collectTrendshift } from "@boldcap/scout/trendshift";

import { assertLocal, failure, RequestError } from "@/lib/server/request";

export async function GET(request: Request) {
  try {
    assertLocal(request, true);
    const parameters = new URL(request.url).searchParams;
    const source = parameters.get("source") ?? "github-trending";
    if (source === "arxiv") {
      const categories = parameters.getAll("category");
      const selected = categories.length ? arxivCategorySchema.array().max(2).safeParse(categories) : undefined;
      if (selected && !selected.success) throw new RequestError("Choose Machine Learning (cs.LG), Artificial Intelligence (cs.AI), or both.");
      return Response.json({ candidates: await collectArxiv(selected?.data) });
    }
    if (source === "hugging-face-papers") {
      const date = parameters.get("date") ?? undefined;
      if (date !== undefined && !huggingFacePaperDateSchema.safeParse(date).success) {
        throw new RequestError("Choose a valid edition date in YYYY-MM-DD format.");
      }
      return Response.json({ candidates: await collectHuggingFacePapers(date, request.signal) });
    }
    if (source === "hacker-news") return Response.json({ candidates: await collectHackerNews(request.signal) });
    if (source === "trendshift") return Response.json({ candidates: await collectTrendshift(parameters.get("topic") ?? "", request.signal) });
    if (source === "github-trending") return Response.json({ candidates: await collectGitHubTrending(request.signal) });
    throw new RequestError("Choose arXiv, Hugging Face Daily Papers, Hacker News, Trendshift, or GitHub Trending.");
  } catch (error) {
    return failure(error, "Could not load this Scout source. Try again.");
  }
}
