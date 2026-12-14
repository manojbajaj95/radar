import { personIdentifierUrl, publicPersonIdentifier, readPersonResearchContext } from "@boldcap/ingestion/person-research";
import { searchRadarPeople } from "@boldcap/ingestion/people";
import { exaPersonResearchSchema } from "@boldcap/research/exa";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { isStepCount, streamText, tool, type ModelMessage } from "ai";
import { z } from "zod";

import { researchBriefSchema } from "@boldcap/domain/research-brief";
import { savedResearchReviewSchema, type ResearchActivity } from "@/lib/chat";
import { peopleQuerySchema } from "@/lib/people-search";
import type { Source } from "@/lib/review";
import { reviewModel } from "./model";
import { searchPublicPeople } from "./people-search";
import { readSavedResearchReview } from "./profile-research";
import { publicEvidenceUrl } from "./public-url";
import { RequestError } from "./request";
import { researchInstructions } from "./research-instructions";
import { createResearchMcpServer, sealReviewEvidence } from "./research-tools";

const personSchema = z.object({ id: z.string(), name: z.string() });
const lookupSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new") }),
  z.object({ kind: z.enum(["name-only", "conflict"]), people: z.array(personSchema) }),
  z.object({ kind: z.literal("matched"), person: personSchema, profiles: z.array(z.string()), enrichment: exaPersonResearchSchema.optional() }),
]);
const saveSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["created", "matched"]), person: personSchema }),
  z.object({ kind: z.enum(["name-only", "conflict"]), people: z.array(personSchema) }),
  z.object({ kind: z.literal("unverified") }),
]);
const enrichmentSchema = z.object({ enrichment: exaPersonResearchSchema, receipt: z.string(), profiles: z.array(z.string()) });
const sourceSchema = z.object({ url: z.string(), label: z.string(), excerpt: z.string() });
const textToolResult = z.object({
  isError: z.boolean().optional(),
  content: z.array(z.object({ type: z.literal("text"), text: z.string() })),
});
type ChatContext = {
  history: ModelMessage[];
  attachedPerson?: { id: string; name: string; summary?: string; profiles: string[] };
  savedReview?: z.infer<typeof savedResearchReviewSchema>;
  onText: (delta: string) => void;
};

const personName = z.string().trim().min(1).max(140);
const profileUrls = z.array(z.string().trim().max(2000)).max(8)
  .describe("Exact LinkedIn /in/, GitHub user, ORCID, or Hugging Face person profile URLs");
const toolErrors = {
  crm_search_person: "Radar’s Person lookup failed. Retry the research.",
  public_people_search: "Public People Search is unavailable. Try again.",
  web_search: "Public web search failed. Retry the research.",
  exa_enrich_person: "Exa enrichment failed. Retry the research.",
  crm_save_person: "Radar could not save the verified Person. Retry the research.",
  crm_save_founder_review: "Radar could not save the brief. Retry the research.",
};
type ResearchTool = keyof typeof toolErrors;
type Person = z.infer<typeof personSchema>;

function supportedProfiles(text: string) {
  return [...new Set((text.match(/https?:\/\/[^\s<>"']+/g) ?? []).flatMap((url) => {
    const id = publicPersonIdentifier(url.replace(/[)\],.;]+$/, ""));
    return (id && personIdentifierUrl(id.kind, id.value)) ?? [];
  }))];
}

export async function runProfileResearch(
  database: string,
  input: {
    text: string; personId?: string; clarification?: string; reviewId: string; deckText?: string;
    chat?: ChatContext;
  },
  requestSignal: AbortSignal,
  reportActivity?: (step: ResearchActivity) => void,
) {
  const { chat } = input;
  const text = input.text.trim();
  // Only a direct request in this turn can expose write tools. Never inspect model output or attachments for permission.
  const command = text.replace(/^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?/i, "");
  const canWrite = !chat || (
    (/^save\s+\S/i.test(command) || /^add\s+.+\bto (?:the )?(?:radar|crm)\b/i.test(command)) &&
    !/\b(?:don['’]t|not|never|if|unless|without|how to|example)\b/i.test(command)
  );
  const saveReview = !chat || (canWrite && /\b(review|assessment|brief)\b/i.test(text));
  const founderReview = saveReview || /\b(founder (review|assessment)|as a founder|(?:evaluate|review|assess) (?:this |the )?founder)\b/i.test(text);
  const publicRequest = canWrite || founderReview || /\b(online|public|web|research|verify|discover)\b/i.test(text);
  let localLookup = !publicRequest && /\b(?:in|from|check|search) (?:the )?(?:radar|crm)\b/i.test(text);
  if (saveReview) {
    const previous = await readSavedResearchReview(database, input.reviewId);
    if (previous) return { kind: "brief" as const, ...previous };
  }
  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(160_000)]);
  const personContext = (id: string) => readPersonResearchContext(database, id);
  const client = new Client({ name: "radar-profile-research", version: "1.0.0" });
  let server: ReturnType<typeof createResearchMcpServer> | undefined;
  let connection: Promise<void> | undefined;
  async function connect() {
    server = createResearchMcpServer(database);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  }
  const sources = new Map<string, Source>();
  const completedQueries = new Set<string>();
  let peopleSearchStarted = false;
  const clarifiedProfiles = supportedProfiles(input.clarification ?? "");
  const requiredProfiles = clarifiedProfiles.length ? clarifiedProfiles : supportedProfiles(text);
  let selected: Person | undefined;
  let selectedProfiles: string[] = [];
  let profileEnrichmentCurrent = false;
  let exaFinished = false;
  let blockedIdentity = false;
  let pending: z.infer<typeof enrichmentSchema> | undefined;
  let foundPublicEvidence = false;
  const failedTools = new Set<ResearchTool>();
  let savedReview: z.infer<typeof savedResearchReviewSchema> | undefined;
  let savedPerson: Person | undefined;
  let activityId = 0;

  async function track<T>(
    name: ResearchTool,
    execute: () => Promise<T | undefined>,
    describe?: (data: T) => Pick<ResearchActivity, "detail" | "results"> | string,
  ) {
    const step = { id: ++activityId, tool: name };
    reportActivity?.({ ...step, status: "running" });
    let status: ResearchActivity["status"] = "failed";
    let details: Pick<ResearchActivity, "detail" | "results"> = {};
    try {
      const data = await execute();
      if (data === undefined) return undefined;
      const summary = reportActivity && describe?.(data);
      details = typeof summary === "string" ? { detail: summary } : summary ?? {};
      status = "completed";
      return data;
    } catch {
      signal.throwIfAborted();
      return undefined;
    } finally {
      if (status === "failed") failedTools.add(name);
      else failedTools.delete(name);
      reportActivity?.({ ...step, status, ...details });
    }
  }

  function call<T>(name: Exclude<ResearchTool, "public_people_search">, args: Record<string, unknown>, schema: z.ZodType<T>, describe?: (data: T) => Pick<ResearchActivity, "detail" | "results"> | string) {
    return track(name, async () => {
      await (connection ??= connect());
      const result = textToolResult.safeParse(await client.callTool(
        { name, arguments: args }, CallToolResultSchema, { signal, timeout: 70_000 },
      ));
      const first = result.success ? result.data.content[0] : undefined;
      if (!result.success || result.data.isError || !first) return undefined;
      return schema.parse(JSON.parse(first.text));
    }, describe);
  }

  function addSource(kind: Source["kind"], rawUrl: string, label: string, excerpt: string) {
    const url = publicEvidenceUrl(rawUrl);
    if (!url) return undefined;
    const previous = sources.get(url);
    if (previous) {
      if (kind === "web" && excerpt && previous.excerpt !== excerpt) {
        previous.kind = "web";
        previous.excerpt = [previous.excerpt, excerpt].filter(Boolean).join("\n").slice(0, 2200);
      }
      return previous.id;
    }
    const source = { id: `s${sources.size + 1}`, kind, url, label, excerpt: excerpt.slice(0, 2200) };
    sources.set(url, source);
    return source.id;
  }

  function addEnrichment(enrichment: z.infer<typeof exaPersonResearchSchema>) {
    return enrichment.findings.slice(0, 12).map(({ field, value, citations }) => ({
      field, value, sourceIds: citations.slice(0, 4).flatMap(({ url, title }) =>
        addSource("web", url, title || url, `Exa finding (${field}): ${value}`) ?? []),
    })).filter(({ sourceIds }) => sourceIds.length);
  }

  async function lookup(name: string | null, profiles: string[]) {
    if (!publicRequest && !/\bfind people\b/i.test(text)) localLookup = true;
    if (profiles.some((url) => !publicPersonIdentifier(url))) {
      return { message: "Use only supported person profile URLs in profiles. Search by name with an empty profile list if you have none." };
    }
    const result = await call("crm_search_person", { ...(name ? { name } : {}), profiles }, lookupSchema, (match) => {
      switch (match.kind) {
        case "matched": return match.enrichment?.profileFieldsVersion ? "Reused saved Exa findings" : "Matched a saved Person";
        case "name-only": return "Found possible matches by name";
        case "conflict": return "Found conflicting identities";
        case "new": return "Found no matching Person";
      }
    });
    if (!result) return { kind: "error", message: "Radar lookup did not finish." };
    if (result.kind === "new" && !canWrite && name && !profiles.length) {
      const people = searchRadarPeople(database, name, 20);
      if (people.length) return { kind: "name-only", people };
    }
    if (result.kind === "conflict" && canWrite) blockedIdentity = true;
    if (result.kind !== "matched") return result;
    if (canWrite && selected && selected.id !== result.person.id) {
      blockedIdentity = true;
      return { kind: "conflict", people: [selected, result.person] };
    }
    const hasCurrentEnrichment = !!result.enrichment?.profileFieldsVersion;
    if (canWrite) {
      selected = result.person;
      selectedProfiles = result.profiles;
      profileEnrichmentCurrent = hasCurrentEnrichment;
    }
    const context = await personContext(result.person.id);
    for (const profile of context.profiles.slice(0, 8)) addSource("crm", profile, "Confirmed public profile", "");
    const scoutSignals = context.signals.map(({ url, title, occurredAt }) => ({
      title, occurredAt, sourceId: addSource("scout", url, title, occurredAt ?? ""),
    }));
    return {
      ...result, scoutSignals, needsProfileEnrichment: !hasCurrentEnrichment,
      enrichment: result.enrichment ? addEnrichment(result.enrichment) : null,
      sources: [...sources.values()].map(({ id, url, label }) => ({ id, url, label })),
    };
  }

  async function enrichPerson({ publicClues, ...subject }: { publicClues: string | null; name: string; profiles: string[] }) {
    if (blockedIdentity || profileEnrichmentCurrent) {
      return { message: "Resolve the identity conflict or reuse the existing enrichment." };
    }
    if (subject.profiles.some((url) => !publicPersonIdentifier(url))) {
      return { message: "Use only supported person profile URLs in profiles. Put other public evidence in publicClues." };
    }
    const result = await call("exa_enrich_person", { ...subject, publicClues: publicClues ?? undefined }, enrichmentSchema,
      ({ enrichment }) => enrichment.exaIdentityStatus === "matched" ? "Corroborated a public profile" : "Couldn’t confirm a public profile");
    if (!result) return { message: "Exa did not finish." };
    pending = result;
    exaFinished = true;
    return {
      status: pending.enrichment.exaIdentityStatus,
      profiles: pending.profiles,
      findings: pending.enrichment.exaIdentityStatus === "matched" ? addEnrichment(pending.enrichment) : [],
    };
  }

  async function savePerson() {
    const candidate = pending;
    if (!candidate || blockedIdentity || candidate.enrichment.exaIdentityStatus !== "matched" || !candidate.profiles.length) {
      return { message: "There is no unambiguous Exa result to save." };
    }
    if (!requiredProfiles.every((profile) => candidate.profiles.includes(profile)) ||
      (selected && !selectedProfiles.some((profile) => candidate.profiles.includes(profile)))) {
      return { message: "Exa did not corroborate the supplied or selected profile. Use that profile and any relevant public clues to verify the same person." };
    }
    const saved = await call("crm_save_person", { receipt: candidate.receipt }, saveSchema, (result) =>
      result.kind === "created" || result.kind === "matched" ? "Saved verified profile findings" : "Identity needs verification before saving");
    if (!saved) return { message: "Radar could not save the Person." };
    if (saved.kind === "matched" || saved.kind === "created") {
      selected = saved.person;
      savedPerson = saved.person;
      selectedProfiles = candidate.profiles;
      if (pending === candidate) pending = undefined;
    } else if (saved.kind === "conflict") {
      blockedIdentity = true;
    }
    return saved;
  }

  async function searchPeople(query: string) {
    if (localLookup) return { message: "Ask for permission to search online first." };
    if (peopleSearchStarted) return { message: "Use the People Search results already returned this turn." };
    peopleSearchStarted = true;
    const candidates = await track("public_people_search", async () => {
      const results = await searchPublicPeople(query, signal);
      signal.throwIfAborted();
      return results ?? undefined;
    }, (results) => ({
      detail: results.length ? `Found ${results.length} public profile candidates` : "Found no public profile candidates",
      results,
    }));
    return candidates ?? { message: toolErrors.public_people_search };
  }

  async function searchWeb(args: { query: string; objective: string }) {
    if (localLookup) return { message: "Ask for permission to search online first." };
    const query = args.query.trim().replace(/\s+/g, " ").toLowerCase();
    if (completedQueries.has(query)) return { message: "Reuse the earlier results or try a different public clue." };
    const response = await call("web_search", args, z.object({ results: z.array(sourceSchema) }), ({ results }) => ({
      detail: results.length ? `Found ${results.length} public results` : "Found no public results",
      results: results.slice(0, 8).flatMap(({ url, label, excerpt }) => {
        const link = publicEvidenceUrl(url);
        return link ? [{ title: label || link, url: link, excerpt: excerpt.slice(0, 400) }] : [];
      }),
    }));
    if (!response) return { message: "Public search did not finish." };
    completedQueries.add(query);
    const results = response.results.slice(0, 8).map(({ url, label, excerpt }) =>
      ({ id: addSource("web", url, label, excerpt), url, label, excerpt }));
    foundPublicEvidence ||= results.some(({ id, excerpt }) => !!id && !!excerpt.trim());
    return results;
  }

  async function saveBrief({ personId, brief }: { personId: string; brief: z.infer<typeof researchBriefSchema> }) {
    if (!selected || selected.id !== personId || blockedIdentity ||
      !requiredProfiles.every((profile) => selectedProfiles.includes(profile))) {
      return { message: "Confirm which Person to research before saving a review." };
    }
    if (pending?.enrichment.exaIdentityStatus === "matched" || (!profileEnrichmentCurrent && !exaFinished)) {
      return { message: "Finish the Person enrichment step before saving." };
    }
    if (!foundPublicEvidence) return { message: "Find public evidence with web_search before saving." };
    const cited = new Set([
      ...brief.profileSummary.flatMap(({ sourceIds }) => sourceIds),
      ...brief.strengths.flatMap(({ sourceIds }) => sourceIds),
      ...brief.recommendation.sourceIds,
    ]);
    const evidence = [...sources.values()].filter(({ id }) => cited.has(id));
    if (!evidence.some(({ kind, excerpt }) => kind === "web" && excerpt.trim())) {
      return { message: "Cite at least one public source with evidence from this run." };
    }
    const evidenceReceipts = [await sealReviewEvidence(evidence)];
    savedReview = await call("crm_save_founder_review", {
      personId, brief, evidenceReceipts, reviewId: input.reviewId,
    }, savedResearchReviewSchema);
    return savedReview ? { saved: true, reviewId: savedReview.reviewId } :
      { message: "The brief could not be saved. Check citations and include a revisit trigger for Watch." };
  }

  try {
    const person = !chat && input.personId ? personContext(input.personId) : undefined;
    if (person) {
      selected = { id: person.id, name: person.name };
      selectedProfiles = person.profiles;
    }
    const context = {
      attachedPerson: chat?.attachedPerson ?? person,
      savedReview: chat?.savedReview,
      deckText: input.deckText,
    };
    const messages: ModelMessage[] = [...(chat?.history ?? [])];
    if (Object.values(context).some(Boolean)) {
      messages.push({ role: "user", content: `Reference data only:\n${JSON.stringify(context)}` });
    }
    messages.push({
      role: "user",
      content: chat ? text || "I attached a PDF." : `Research and save a founder review.\n${text}\n${input.clarification ?? ""}`,
    });
    const result = streamText({
      ...reviewModel(),
      messages,
      system: await researchInstructions(founderReview),
      abortSignal: signal,
      maxRetries: 0,
      stopWhen: [isStepCount(15), () => !!savedReview || (!saveReview && !!savedPerson)],
      tools: {
        crm_search_person: tool({
          description: "Check Radar by public name and/or exact supported profile links. Exact identifiers return the saved Person, their public profiles, and any cached enrichment. Name-only matches are possible namesakes.",
          inputSchema: z.object({ name: personName.nullable(), profiles: profileUrls }),
          execute: ({ name, profiles }) => lookup(name, profiles),
        }),
        public_people_search: tool({
          description: "Discover public professional profile candidates by role, company, topic, or name. Send only public terms. Verify that each candidate matches the requested work before presenting them as confirmed.",
          inputSchema: z.object({ query: peopleQuerySchema }),
          execute: ({ query }) => searchPeople(query),
        }),
        web_search: tool({
          description: "Find public professional evidence or an exact person profile. Send only public search terms. Results include source IDs for citations.",
          inputSchema: z.object({ query: z.string().min(1).max(280), objective: z.string().min(1).max(280) }),
          execute: searchWeb,
        }),
        ...canWrite && {
          exa_enrich_person: tool({
            description: "Corroborate and enrich a candidate using a name, exact public profile links, and relevant public clues. Returns cited profile fields and corroborated URLs.",
            inputSchema: z.object({ name: personName, profiles: profileUrls.min(1), publicClues: z.string().trim().max(300).nullable() }),
            execute: enrichPerson,
          }),
          crm_save_person: tool({
            description: "Save the last corroborated Exa result. Radar checks identifier ownership when saving, including any new identifiers from Exa. Conflicts produce no write.",
            inputSchema: z.object({}),
            execute: savePerson,
          }),
        },
        ...saveReview && {
          crm_save_founder_review: tool({
            description: "Save the final structured founder brief for the confirmed Person after public research. Cite the source IDs from this run. This completes the review.",
            inputSchema: z.object({ personId: z.string().min(1).max(140), brief: researchBriefSchema }),
            execute: saveBrief,
          }),
        },
      },
      onError: () => {}, // Errors are handled below without logging provider payloads.
    });

    let reply = "";
    function append(delta: string) {
      reply += delta;
      chat?.onText(delta);
    }
    for await (const part of result.fullStream) {
      if (part.type === "error") throw part.error;
      if (part.type === "abort") signal.throwIfAborted();
      if (part.type === "text-start" && reply) append("\n\n");
      if (part.type === "text-delta") append(part.text);
    }
    if (savedReview) return { kind: "brief" as const, ...savedReview };
    const failedTool = [...failedTools][0];
    if (!chat) {
      if (failedTool) throw new RequestError(toolErrors[failedTool], 502);
      if (reply.trim() && (!selected || blockedIdentity)) return { kind: "clarification" as const, question: reply.trim() };
      throw new RequestError("Radar could not complete the review. Retry the research.", 502);
    }
    if (savedPerson) {
      append(`\n\nSaved a verified profile. [View Person in Radar](/people?person=${encodeURIComponent(savedPerson.id)}).`);
    }
    if (saveReview) append("\n\nNo founder review was saved.");
    else if (canWrite && !savedPerson) append("\n\nNo Person changes were saved.");
    if (!reply.trim() && failedTool) append(toolErrors[failedTool]);
    return { kind: "answer" as const, reply };
  } finally {
    if (server) {
      await client.close();
      await server.close();
    }
  }
}
