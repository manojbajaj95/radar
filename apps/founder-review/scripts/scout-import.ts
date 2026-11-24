import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { enrichPeople } from "@boldcap/research";
import { collectArxiv } from "@boldcap/scout/arxiv";
import { collectHuggingFacePapers } from "@boldcap/scout/hugging-face-papers";
import { huggingFacePaperDateSchema, isArxiv, isHuggingFacePaper, reviewCandidate } from "@boldcap/scout";

import { applyApproval, preview, type Approval } from "../lib/server/approval.ts";
import { env } from "../lib/server/request.ts";
import { prepareScoutImport, scoutLeads } from "../lib/server/scout-import.ts";
import { getScoutPersonAccess, nameOf } from "../lib/server/twenty.ts";
import { personStatusDefaultsToNew, workspace } from "../lib/server/twenty-cli.ts";

const usage = `Usage: yarn workspace founder-review scout-import [--source both|arxiv|hugging-face-papers] [--date YYYY-MM-DD] [--limit 1–20] [--preview]

Defaults to both sources and five papers. The Hugging Face date defaults to today.
arXiv uses the latest published daily edition.
--preview prints the enriched proposals without asking to add them to CRM.`;

function print(value: string) {
  console.log(stripVTControlCharacters(value));
}

function printPreview(approval: Approval) {
  const { profile } = approval;
  const { person, company } = preview(approval);
  const lookup = new Map(profile.sources.map((source) => [source.id, source.url]));
  print(`\n${person.name} · ${person.operation === "Create" ? "Create as New" : "Existing Person"}`);
  print(`  Summary: ${profile.aiAssessment.summary}`);
  if (profile.companyDetails) print(`  Verified company: ${profile.companyDetails.name.value}${company ? ` (${company.operation} in Twenty)` : " (kept in the Note)"}`);
  if (person.fields.length) print(`  Person fields: ${person.fields.map(({ label, value }) => `${label} = ${value}`).join(" · ")}`);
  const links = { GitHub: profile.personalDetails.githubUrl, X: profile.personalDetails.xUrl, "Personal website": profile.personalDetails.websiteUrl };
  const noteLinks = Object.entries(links).flatMap(([label, finding]) =>
    finding && !person.fields.some((field) => field.label === label) ? [`${label} = ${finding.value}`] : []);
  if (noteLinks.length) print(`  Note fields: ${noteLinks.join(" · ")}`);
  for (const { value } of profile.personalDetails.notes) print(`  Research: ${value}`);
  for (const field of company?.fields ?? []) print(`  Company ${field.label}: ${field.value}`);
  for (const gap of profile.aiAssessment.lows) print(`  Evidence gap: ${gap.detail}`);
  const citations = [...new Set([
    ...profile.sources.filter(({ kind }) => kind === "scout").map(({ url }) => url),
    ...(profile.aiAssessment.summarySourceIds ?? []).map((id) => lookup.get(id)),
    ...person.fields.map(({ sourceId }) => sourceId && lookup.get(sourceId)),
    ...company?.fields.map(({ sourceId }) => sourceId && lookup.get(sourceId)) ?? [],
    ...profile.companyDetails?.name.sourceIds.map((id) => lookup.get(id)) ?? [],
  ].filter(Boolean))];
  for (const url of citations) print(`  Source: ${url}`);
}

export async function runScoutImport(args: string[]) {
  try {
    const { values } = parseArgs({ args, options: {
      source: { type: "string", default: "both" }, date: { type: "string" },
      limit: { type: "string", default: "5" }, preview: { type: "boolean" }, help: { type: "boolean" },
    } });
    if (values.help) { print(usage); return; }
    const { source, date } = values;
    const limit = Number(values.limit);
    if (!["both", "arxiv", "hugging-face-papers"].includes(source) || !/^\d+$/.test(values.limit) || limit < 1 || limit > 20 ||
      (date !== undefined && (source === "arxiv" || !huggingFacePaperDateSchema.safeParse(date).success))) {
      throw new Error(usage);
    }
    const [arxivEdition, huggingFace] = await Promise.all([
      source === "hugging-face-papers" ? undefined : collectArxiv(),
      source === "arxiv" ? [] : collectHuggingFacePapers(date),
    ]);
    if (arxivEdition) print(`arXiv edition ${arxivEdition.editionDate} · ${arxivEdition.results.length} papers shortlisted`);
    const arxiv = arxivEdition?.results ?? [];
    const papers = Array.from({ length: Math.max(arxiv.length, huggingFace.length) }, (_, index) => [arxiv[index], huggingFace[index]])
      .flat().flatMap((result) => {
        const candidate = result && reviewCandidate(result);
        return candidate && (isArxiv(candidate) || isHuggingFacePaper(candidate)) ? [candidate] : [];
      });
    const leads = scoutLeads(papers, limit);
    if (!leads.length) { print("No papers with first-listed authors in this Scout run."); return; }

    const apiKey = env("PARALLEL_API_KEY");
    const [actor, access] = await Promise.all([workspace(), getScoutPersonAccess()]);
    if (!access.create.has("investmentStatus") && !await personStatusDefaultsToNew()) {
      throw new Error("This Twenty connection cannot set Person status and the workspace default is not New.");
    }
    print(`Enriching ${leads.length} ${leads.length === 1 ? "person" : "people"} before preview…`);
    const results = await enrichPeople(leads.map(({ name, sources }) => ({ name, sourceUrls: sources.flatMap(({ url }) => url ? [url] : []) })), { apiKey });
    const proposals = new Map<string, Approval>();
    for (const [index, lead] of leads.entries()) {
      try {
        const draft = await prepareScoutImport(lead, results[index]);
        if ("held" in draft) {
          const matches = draft.matches?.map((person) => `${nameOf(person)} (${person.investmentStatus ?? "status unavailable"})`);
          print(`\n${lead.name} · Held: ${draft.held}${matches?.length ? ` ${matches.join(", ")}` : ""}`);
          if (draft.summary) print(`  Summary: ${draft.summary}`);
        } else if (proposals.has(draft.approval.person.id)) {
          print(`\n${lead.name} · Already in this preview.`);
        } else {
          proposals.set(draft.approval.person.id, draft.approval);
          printPreview(draft.approval);
        }
      } catch (error) {
        print(`\n${lead.name} · Held: ${error instanceof Error ? error.message : "Could not prepare profile."}`);
      }
    }
    if (!proposals.size) { print("\nNo People ready to add to Twenty."); return; }
    if (values.preview || !stdin.isTTY || !stdout.isTTY) { print("\nPreview complete. No CRM records written."); return; }

    const terminal = createInterface({ input: stdin, output: stdout });
    let answer: string;
    try {
      answer = await terminal.question(`\nType ADD to save ${proposals.size} ${proposals.size === 1 ? "profile" : "profiles"} in ${actor.origin}: `);
    } finally {
      terminal.close();
    }
    if (answer.trim() !== "ADD") { print("Cancelled. No CRM records written."); return; }

    for (const approval of proposals.values()) {
      try {
        const saved = await applyApproval(approval, actor);
        print(`${approval.person.name} · ${saved.personUrl}`);
      } catch (error) {
        process.exitCode = 1;
        print(`${approval.person.name} · Save incomplete: ${error instanceof Error ? error.message : "Check Twenty and retry."}`);
      }
    }
  } catch (error) {
    process.exitCode = 1;
    print(error instanceof Error ? error.message : "Scout import failed.");
  }
}
