import type { D1Database } from "@cloudflare/workers-types";
import { saveD1ResearchPerson, searchD1ResearchPeople } from "@boldcap/ingestion/d1-research";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createHash } from "node:crypto";
import { researchBriefSchema, reviewSourceSchema, type ReviewSource } from "@boldcap/domain/research-brief";
import { corroboratedProfiles, personIdentifierUrl, publicPersonIdentifier, saveResearchPerson, searchResearchPeople } from "@boldcap/ingestion/person-research";
import { exaPersonResearchSchema, researchPublicPerson } from "@boldcap/research/exa";
import { z } from "zod";

import { getLinkedinProfile, linkedinProfileInput } from "./linkedin-profile";
import { publicSearch } from "./public-search";
import { saveResearchReview } from "./profile-research";
import { publicEvidenceUrl } from "./public-url";
import { env } from "./request";
import { open, seal } from "./review-token";

const name = z.string().trim().min(1).max(140);
const profiles = z.array(z.string().trim().max(2000)).max(8);
const candidate = z.object({
  name, profiles: profiles.min(1), publicClues: z.string().trim().max(300).optional(),
});
const receiptInput = z.object({ candidate, enrichment: exaPersonResearchSchema });
const evidenceReceipt = z.object({ sources: z.array(reviewSourceSchema).max(110) });

export function sealReviewEvidence(sources: ReviewSource[]) {
  return seal(evidenceReceipt.parse({ sources }), "research-tools", "review-evidence");
}

function checkedProfiles(urls: string[]) {
  return [...new Set(urls.map((url) => {
    const id = publicPersonIdentifier(url);
    if (!id) throw new Error("Use public LinkedIn, GitHub, or ORCID person profile URLs.");
    return personIdentifierUrl(id.kind, id.value)!;
  }))];
}

async function toolResult(run: () => unknown | Promise<unknown>, fallback: string) {
  try {
    const result = await run();
    return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
  } catch {
    return { isError: true, content: [{ type: "text" as const, text: fallback }] };
  }
}

export function createResearchMcpServer(database: string | D1Database, { readOnly = false } = {}) {
  const server = new McpServer({ name: "radar-research", version: "1.0.0" });
  server.registerTool("crm_search_person", {
    description: "Search Radar by exact public profile URLs, with an optional name lookup. A name-only result is a possible namesake. Exact matches include saved Exa enrichment when available.",
    inputSchema: { name: name.optional(), profiles },
    annotations: { readOnlyHint: true },
  }, (input) => toolResult(
    () => {
      const subject = { ...input, profiles: checkedProfiles(input.profiles) };
      return typeof database === "string" ? searchResearchPeople(database, subject) : searchD1ResearchPeople(database, subject);
    },
    "CRM lookup failed. Check the public profile URLs and retry.",
  ));

  if (readOnly) return server;

  server.registerTool("exa_enrich_person", {
    description: "Research a candidate from public identity clues. No CRM ID is needed. Returns cited findings, corroborated profiles, and a receipt to pass to crm_save_person.",
    inputSchema: candidate.shape,
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, (input, { signal }) => toolResult(async () => {
    const checked = { ...input, profiles: checkedProfiles(input.profiles) };
    const enrichment = await researchPublicPerson(checked, env("EXA_API_KEY"), signal);
    return {
      enrichment,
      profiles: corroboratedProfiles(enrichment).map(({ url }) => url),
      receipt: await seal({ candidate: checked, enrichment }, "research-tools", "enrichment"),
    };
  }, "Exa enrichment failed. Check the public profile clues and provider configuration before retrying."));

  server.registerTool("crm_save_person", {
    description: "Save a verified candidate and their enrichment using the receipt returned by Exa. Reuses exact matches, verifies identifier ownership in the same transaction, and reports conflicts without merging records.",
    inputSchema: { receipt: z.string().min(1).max(150_000) },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  }, ({ receipt }) => toolResult(async () => {
    const saved = await open<unknown>(receipt, "research-tools", "enrichment");
    const { candidate: subject, enrichment } = receiptInput.parse(saved);
    return typeof database === "string"
      ? saveResearchPerson(database, subject, enrichment) : saveD1ResearchPerson(database, subject, enrichment);
  }, "Could not save the enriched Person. Check the receipt or repeat enrichment."));

  server.registerTool("web_search", {
    description: "Find public professional evidence. Use short search queries about the person's public work and role. Returns links and evidence excerpts.",
    inputSchema: { query: z.string().trim().min(1).max(280), objective: z.string().trim().min(1).max(280) },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, ({ query, objective }, { signal }) => toolResult(async () => {
    const results = (await publicSearch([query], objective, signal, publicEvidenceUrl)).flatMap(({ url, ...source }) =>
      url ? [{ ...source, url, id: createHash("sha256").update(url).digest("hex") }] : []);
    return { results, evidenceReceipt: await sealReviewEvidence(results) };
  }, "Public web search could not finish. Try another query."));

  server.registerTool("get_linkedin_profile", {
    description: "Retrieve public professional details for an exact LinkedIn person profile URL. Returns the profile, a citable source, and its evidence receipt.",
    inputSchema: linkedinProfileInput,
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, ({ url }, { signal }) => toolResult(async () => {
    const { profile, ...evidence } = await getLinkedinProfile(url, signal);
    const source: ReviewSource = {
      ...evidence, kind: "web", id: createHash("sha256").update(evidence.url).digest("hex"),
    };
    return { profile, source, evidenceReceipt: await sealReviewEvidence([source]) };
  }, "LinkedIn profile lookup could not finish. Check the profile URL and HarvestAPI configuration."));

  server.registerTool("crm_save_founder_review", {
    description: "Save one cited founder brief for a confirmed Radar Person. Use source IDs and signed evidence receipts from web_search or get_linkedin_profile. Use the same review ID when retrying. Returns the saved brief and Person link.",
    inputSchema: {
      personId: z.string().min(1).max(140),
      reviewId: z.uuid(),
      brief: researchBriefSchema,
      evidenceReceipts: z.array(z.string().min(1).max(500_000)).min(1).max(5),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  }, ({ personId, reviewId, brief, evidenceReceipts }) => toolResult(async () => {
    const evidence = await Promise.all(evidenceReceipts.map(async (receipt) =>
      evidenceReceipt.parse(await open<unknown>(receipt, "research-tools", "review-evidence"))));
    return saveResearchReview(database, personId, reviewId, brief, evidence.flatMap(({ sources }) => sources));
  }, "Could not save the founder review. Check the Person, evidence receipts, and the recommendation requirements."));

  return server;
}
