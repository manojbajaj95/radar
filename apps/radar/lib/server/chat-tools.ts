import { randomUUID } from "node:crypto";
import { tool } from "ai";
import { z } from "zod";

import { founderProfileInputSchema, type FounderProfile, type Source } from "@/lib/review";
import { publicSearch } from "./public-search";
import { lookupRadarPerson, prepareRadarReview } from "./radar-review";
import { buildFounderProfile } from "./research";
import { RequestError } from "./request";

const searchInputSchema = z.object({
  queries: z.array(z.string().trim().min(2).max(160)).min(1).max(3),
  objective: z.string().trim().min(4).max(320),
});

function toolError(error: unknown, fallback: string) {
  return { error: error instanceof RequestError ? error.message : fallback };
}

export function chatTools(supplied: Source[], signal: AbortSignal) {
  const searched = new Set<string>();
  const evidence = new Map<string, Source>();
  const prefix = randomUUID().slice(0, 8);
  let completed = 0;
  let lookupStarted = false;
  let proposalStarted = false;
  let profile: FounderProfile | undefined;
  let matches: Awaited<ReturnType<typeof lookupRadarPerson>> | undefined;

  const tools = {
    searchWeb: tool({
      description: "Search public websites and return source IDs, URLs, and supporting excerpts. Call repeatedly with different queries to resolve namesakes, investigate career or execution, and fill specific gaps. Send public search terms only.",
      inputSchema: searchInputSchema,
      async execute({ queries, objective }) {
        const fresh = queries.filter((query) => !searched.has(query.toLowerCase()));
        if (!fresh.length) return { error: "These queries already ran. Try a different source or search angle." };
        for (const query of fresh) searched.add(query.toLowerCase());
        try {
          const results = await publicSearch(fresh, objective, signal);
          const sources = [...new Map(results.flatMap((result) => {
            if (!result.url) return [];
            const existing = evidence.get(result.url);
            const source = existing
              ? { ...existing, excerpt: [...new Set([existing.excerpt, result.excerpt])].filter(Boolean).join("\n").slice(0, 2400) }
              : { ...result, id: `web-${prefix}-${evidence.size + 1}` };
            evidence.set(result.url, source);
            return [[source.id, source] as const];
          })).values()];
          return { sources };
        } catch (error) {
          return toolError(error, "This public search could not finish. Try a more targeted query.");
        } finally {
          completed++;
        }
      },
    }),
    showFounderProfile: tool({
      description: "Show the cited founder profile after researching the identity, career, and execution evidence. Once shown, research is complete for this turn.",
      inputSchema: founderProfileInputSchema,
      execute(input) {
        if (profile) return { error: "The founder profile has already been shown." };
        const sources = [...supplied.map((source) => ({ ...source, excerpt: source.excerpt.slice(0, 800) })), ...evidence.values()];
        const result = buildFounderProfile(input, sources);
        if (completed < 2 || (result.aiAssessment.recommendation.action === "NEEDS_RESEARCH" && completed < 3)) {
          return { error: "Search another angle for the missing identity or execution evidence before showing the profile." };
        }
        profile = result;
        return { profile };
      },
    }),
    lookupRadarPerson: tool({
      description: "Check local Radar People for a public profile identifier match. This tool only reads SQLite.",
      inputSchema: z.object({}),
      execute() {
        if (lookupStarted) return { error: "Radar has already checked for this person." };
        if (!profile || profile.aiAssessment.recommendation.action === "NEEDS_RESEARCH") return { error: "A supported founder profile is required first." };
        lookupStarted = true;
        try {
          matches = lookupRadarPerson(profile);
          return { match: matches };
        } catch (error) {
          return toolError(error, "Radar could not check its People database.");
        }
      },
    }),
    prepareRadarReview: tool({
      description: "Prepare a local proposal for saving the displayed review. This tool cannot write to SQLite.",
      inputSchema: z.object({}),
      async execute() {
        if (proposalStarted) return { error: "The proposal step has already run for this review." };
        if (!profile || !matches || (matches.kind !== "matched" && matches.kind !== "new")) {
          return { error: "Resolve the Person match before preparing a proposal." };
        }
        proposalStarted = true;
        try {
          return { proposal: await prepareRadarReview(profile, matches) };
        } catch (error) {
          return toolError(error, "Radar could not prepare the review for approval.");
        }
      },
      toModelOutput({ output }) {
        return { type: "json", value: "error" in output ? { error: output.error } : { readyForApproval: true } };
      },
    }),
  };

  function activeTools(): Array<keyof typeof tools> {
    if (!profile) return completed >= 2 ? ["searchWeb", "showFounderProfile"] : ["searchWeb"];
    if (profile.aiAssessment.recommendation.action === "NEEDS_RESEARCH" || proposalStarted) return [];
    if (!lookupStarted) return ["lookupRadarPerson"];
    return matches?.kind === "matched" || matches?.kind === "new" ? ["prepareRadarReview"] : [];
  }

  return { tools, activeTools };
}
