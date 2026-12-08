import { searchExaWeb } from "@boldcap/research/exa";
import { z } from "zod";

import type { Source } from "@/lib/review";
import { env, RequestError } from "./request";
import { publicUrl } from "./public-url";

const parallelSearchResponse = z.object({
  results: z.array(z.object({
    title: z.string().nullish(),
    url: z.string(),
    excerpts: z.array(z.string()).nullish(),
  })),
});

async function searchParallelWeb(queries: string[], objective: string, signal: AbortSignal) {
  const searchQueries = [...new Set(queries.map((query) => query.trim()).filter(Boolean))].slice(0, 3);
  if (!searchQueries.length) return [];

  const response = await fetch("https://api.parallel.ai/v1/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": env("PARALLEL_API_KEY") },
    body: JSON.stringify({
      mode: "basic", search_queries: searchQueries, objective: objective.trim() || undefined,
      max_chars_total: 9_000, advanced_settings: { max_results: 6 },
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
    redirect: "error",
  });
  if (response.status === 402) throw new RequestError("Parallel search has no credits. Add funds before retrying.", 502);
  if (!response.ok) throw new Error(`Parallel Search returned HTTP ${response.status}.`);

  const { results } = parallelSearchResponse.parse(await response.json());
  return results.flatMap(({ title, url, excerpts }) => {
    const excerpt = excerpts?.join(" ").trim().slice(0, 1800);
    return excerpt ? [{ url, title: (title?.trim() || url).slice(0, 180), excerpt }] : [];
  }).slice(0, 6);
}

export async function publicSearch(queries: string[], objective: string, signal: AbortSignal,
  sanitizeUrl = publicUrl): Promise<Omit<Source, "id">[]> {
  const provider = process.env.RADAR_SEARCH_PROVIDER?.trim() || "exa";
  if (provider !== "exa" && provider !== "parallel") {
    throw new RequestError("Set RADAR_SEARCH_PROVIDER to exa or parallel.", 503);
  }
  try {
    const results = provider === "parallel"
      ? await searchParallelWeb(queries, objective, signal)
      : await searchExaWeb({ queries, objective }, env("EXA_API_KEY"), signal);
    return results.flatMap(({ title, url, excerpt }) => {
      const safe = sanitizeUrl(url);
      return safe ? [{ kind: "web" as const, label: title, url: safe, excerpt }] : [];
    });
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof RequestError) throw error;
    const status = typeof error === "object" && error && "status" in error ? Number(error.status) : undefined;
    if (status === 402) throw new RequestError("Exa search has no credits. Add funds before retrying.", 502);
    throw new RequestError("Public web search is temporarily unavailable. Try again in a moment.", 502);
  }
}
