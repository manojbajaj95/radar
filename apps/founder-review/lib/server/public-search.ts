import { openai } from "@ai-sdk/openai";
import { generateText } from "ai";
import { z } from "zod";

import type { Source } from "@/lib/review";
import { reviewModel } from "./model";
import { RequestError } from "./request";
import { publicUrl } from "./public-url";

const searchResponse = z.object({
  results: z.array(z.object({
    title: z.string(),
    url: z.string(),
    excerpts: z.array(z.string()).nullish(),
  })),
});

let retryParallelAfter = 0;

export async function publicSearch(queries: string[], objective: string, signal: AbortSignal,
  sanitizeUrl = publicUrl): Promise<Omit<Source, "id">[]> {
  const key = process.env.PARALLEL_API_KEY?.trim();
  if (key && Date.now() > retryParallelAfter) {
    try {
      const response = await fetch("https://api.parallel.ai/v1/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": key },
        body: JSON.stringify({ mode: "basic", search_queries: queries, objective, max_chars_total: 9_000, advanced_settings: { max_results: 6 } }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        redirect: "error",
      });
      if (response.ok) {
        const { results } = searchResponse.parse(await response.json());
        const sources = results.slice(0, 6).flatMap(({ title, url, excerpts }) => {
          const safe = sanitizeUrl(url);
          const excerpt = excerpts?.join(" ").trim().slice(0, 1800);
          return safe && excerpt ? [{ kind: "web" as const, label: title.slice(0, 180), url: safe, excerpt }] : [];
        });
        if (sources.length) return sources;
      } else if ([401, 402, 403, 429].includes(response.status)) {
        retryParallelAfter = Date.now() + 300_000;
      }
    } catch {
      signal.throwIfAborted();
    }
  }

  try {
    const { model, providerOptions } = reviewModel();
    const result = await generateText({
      model,
      tools: { web_search: openai.tools.webSearch({ searchContextSize: "medium" }) },
      toolChoice: { type: "tool", toolName: "web_search" },
      providerOptions: { openai: { ...providerOptions.openai, maxToolCalls: 2 } },
      prompt: `Search for these public professional facts. Write short factual sentences and cite each sentence inline. Keep distinct individuals separate. Objective: ${objective}
Queries: ${queries.join("; ")}`,
      abortSignal: AbortSignal.any([signal, AbortSignal.timeout(40_000)]),
      maxOutputTokens: 4_096,
      maxRetries: 0,
    });
    const results = new Map<string, Omit<Source, "id">>();
    for (const part of result.content) {
      if (part.type !== "text") continue;
      for (const citation of part.citations ?? []) {
        if (citation.source.sourceType !== "url") continue;
        const url = sanitizeUrl(citation.source.url);
        if (!url || results.has(url)) continue;
        const quoteEnd = citation.startIndex ?? citation.endIndex ?? 0;
        const beforeCitation = part.text.slice(0, quoteEnd).trimEnd();
        const sentence = beforeCitation.split(/\n+/).at(-1)?.slice(-550)?.trim();
        const excerpt = citation.citedText?.trim() || (sentence ? `Search summary: ${sentence}` : "");
        results.set(url, { kind: "web", label: (citation.source.title || url).slice(0, 180), url, excerpt });
      }
    }
    return [...results.values()].slice(0, 8);
  } catch {
    signal.throwIfAborted();
    throw new RequestError("Public web search is temporarily unavailable. Try again in a moment.", 502);
  }
}
