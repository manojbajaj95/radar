import { randomUUID } from "node:crypto";
import { tool } from "ai";
import { z } from "zod";

import { founderProfileInputSchema, type FounderProfile, type Source } from "@/lib/review";
import { publicSearch } from "./public-search";
import { buildFounderProfile, lookupFounder, prepareFounderReview } from "./research";
import { RequestError } from "./request";
import { linkValue, nameOf, publicUrl } from "./twenty";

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
  let matches: Awaited<ReturnType<typeof lookupFounder>> | undefined;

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
    lookupTwenty: tool({
      description: "Look up existing Twenty Person and Company matches. The tool reads the CRM and reports ambiguity without changing records.",
      inputSchema: z.object({}),
      async execute() {
        if (lookupStarted) return { error: "Twenty has already been checked for this review." };
        if (!profile || profile.aiAssessment.recommendation.action === "NEEDS_RESEARCH") return { error: "A supported founder profile is required first." };
        lookupStarted = true;
        try {
          matches = await lookupFounder(profile);
          const { person, companyRecord, ambiguous } = matches;
          return {
            ambiguous,
            person: person ? { name: nameOf(person), role: person.jobTitle, company: person.company?.name ?? null, linkedInUrl: publicUrl(linkValue(person.linkedinLink)) } : null,
            company: companyRecord ? { name: companyRecord.name, website: publicUrl(linkValue(companyRecord.domainName)) } : null,
          };
        } catch (error) {
          return toolError(error, "Twenty lookup could not finish.");
        }
      },
    }),
    prepareCrmProposal: tool({
      description: "Prepare proposed Twenty changes for the displayed profile using the completed CRM lookup. This tool cannot write to Twenty.",
      inputSchema: z.object({}),
      async execute() {
        if (proposalStarted) return { error: "The proposal step has already run for this review." };
        if (!profile || !matches || matches.ambiguous) return { error: "A completed, unambiguous Twenty lookup is required." };
        proposalStarted = true;
        try {
          const assessment = await prepareFounderReview(profile, matches);
          return { assessment };
        } catch (error) {
          return toolError(error, "The CRM proposal could not be prepared.");
        }
      },
      toModelOutput({ output }) {
        if ("error" in output) return { type: "json", value: { error: output.error } };
        const { profile, preview } = output.assessment;
        const { sources, ...details } = profile;
        return { type: "json", value: {
          ...details,
          sources: sources.map(({ id, label, url }) => ({ id, label, url: url ?? null })),
          hasProposal: Boolean(preview),
        } };
      },
    }),
  };

  function activeTools(): Array<keyof typeof tools> {
    if (!profile) return completed >= 2 ? ["searchWeb", "showFounderProfile"] : ["searchWeb"];
    if (profile.aiAssessment.recommendation.action === "NEEDS_RESEARCH" || proposalStarted) return [];
    if (!lookupStarted) return ["lookupTwenty"];
    return matches && !matches.ambiguous ? ["prepareCrmProposal"] : [];
  }

  return { tools, activeTools };
}
