import { collectGitHubTrending } from "@boldcap/scout/github-trending";
import { collectHackerNews } from "@boldcap/scout/hacker-news";
import { collectTrendshift } from "@boldcap/scout/trendshift";

import { assertLocal, failure, RequestError } from "@/lib/server/request";

export async function GET(request: Request) {
  try {
    assertLocal(request, true);
    const parameters = new URL(request.url).searchParams;
    const source = parameters.get("source") ?? "github-trending";
    if (source === "hacker-news") return Response.json({ candidates: await collectHackerNews(request.signal) });
    if (source === "trendshift") return Response.json({ candidates: await collectTrendshift(parameters.get("topic") ?? "", request.signal) });
    if (source === "github-trending") return Response.json({ candidates: await collectGitHubTrending(request.signal) });
    throw new RequestError("Choose Hacker News, Trendshift, or GitHub Trending.");
  } catch (error) {
    return failure(error, "Could not load this Scout source. Try again.");
  }
}
