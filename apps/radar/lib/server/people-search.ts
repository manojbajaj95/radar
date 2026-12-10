import { searchExaPeople } from "@boldcap/research/exa";

import type { PublicPersonCandidate } from "@/lib/people-search";
import { publicEvidenceUrl } from "./public-url";

export async function searchPublicPeople(query: string, signal?: AbortSignal): Promise<PublicPersonCandidate[] | null> {
  const key = process.env.EXA_API_KEY?.trim();
  if (!key) return null;
  // Strip credentials, tracking parameters and fragments from pasted profile URLs.
  const publicQuery = /^https?:\/\//i.test(query) ? publicEvidenceUrl(query) : query;
  if (!publicQuery) return [];
  try {
    const results = await searchExaPeople({ query: publicQuery, limit: 10, highlightCharacters: 400 }, key, signal);
    const candidates = new Map<string, PublicPersonCandidate>();
    for (const result of results) {
      const url = publicEvidenceUrl(result.url);
      if (!url || url.length > 2_000 || candidates.has(url)) continue;
      const excerpt = result.highlights?.join(" ").replace(/\s+/g, " ").trim().slice(0, 400);
      candidates.set(url, { title: result.title?.trim().slice(0, 180) || new URL(url).hostname, url, excerpt });
    }
    return [...candidates.values()];
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}
