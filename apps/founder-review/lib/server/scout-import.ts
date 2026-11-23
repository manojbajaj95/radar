import {
  enrichmentProfileFields, hasHighConfidenceEvidence, sameProfileValue, selectEnrichmentFields,
  type CompletedPersonEnrichment, type EnrichmentBasis, type PersonEnrichmentResult, type ProposedValue,
} from "@boldcap/research";
import { arxivPaperUrl, huggingFacePaperUrl, isArxiv, scoutSignal, type ArxivCandidate, type HuggingFacePaperCandidate } from "@boldcap/scout";

import { founderProfileSchema, type Source } from "../review.ts";
import { makeApproval, scoutRecordId, scoutApprovalIsLinked } from "./approval.ts";
import { domainOf, findCompanies, findPeople, getRecord, getScoutPersonAccess, linkValue, profileIdentity, publicUrl, type CrmPerson } from "./twenty.ts";

type Paper = ArxivCandidate | HuggingFacePaperCandidate;
export type ScoutLead = { paperId: string; name: string; sources: Source[] };

const normalizeName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export function scoutLeads(papers: Paper[], limit: number) {
  const leads = new Map<string, ScoutLead>();
  const conflicts = new Set<string>();
  for (const paper of papers) {
    const name = paper.authors[0];
    if (!name) continue;
    const paperId = paper.paperId.replace(/v\d+$/, "");
    const existing = leads.get(paperId);
    if (existing && normalizeName(existing.name) !== normalizeName(name)) {
      conflicts.add(paperId);
      continue;
    }
    const fromArxiv = isArxiv(paper);
    const source: Source = {
      id: fromArxiv ? "scout-arxiv" : "scout-hugging-face",
      label: paper.title,
      kind: "scout",
      url: fromArxiv ? arxivPaperUrl(paper) : huggingFacePaperUrl(paper),
      excerpt: scoutSignal({ ...paper, selectedAuthor: name }),
    };
    if (!existing) leads.set(paperId, { paperId, name, sources: [source] });
    else if (!existing.sources.some(({ id }) => id === source.id)) existing.sources.push(source);
  }
  return [...leads.values()].filter(({ paperId }) => !conflicts.has(paperId)).slice(0, limit);
}

function citesSeparateEvidence(basis: EnrichmentBasis | null, lead: ScoutLead) {
  return basis?.citations.some(({ url }) => {
    const valid = publicUrl(url);
    if (!valid) return false;
    const citation = new URL(valid);
    const paperHost = /(^|\.)(arxiv\.org|huggingface\.co)$/.test(citation.hostname);
    const paperPath = citation.pathname.match(/^\/(?:abs|pdf|html|papers)\/(.+)$/)?.[1]?.replace(/(?:v\d+)?(?:\.pdf)?\/?$/, "");
    return !paperHost || paperPath !== lead.paperId;
  });
}

function prepareProfile(lead: ScoutLead, result: CompletedPersonEnrichment) {
  const sources = [...lead.sources];
  const citations = new Map<string, string>();
  const selection = result.proposedFields;
  const conflicted = (field: keyof typeof selection) => result.conflicts.some((conflict) =>
    typeof conflict === "string" || conflict.field === "identity" || conflict.field === "other" || conflict.field === field);

  function sourceIds(basis: EnrichmentBasis | null) {
    const ids = new Set<string>();
    for (const citation of basis?.citations ?? []) {
      const url = publicUrl(citation.url);
      if (!url) continue;
      let id = citations.get(url);
      if (!id) {
        id = `parallel-${citations.size + 1}`;
        citations.set(url, id);
        sources.push({ id, kind: "web", url, label: citation.title ?? new URL(url).hostname, excerpt: citation.excerpts.join(" ").slice(0, 800) });
      }
      ids.add(id);
      if (ids.size === 6) break;
    }
    return [...ids];
  }

  function sourced(finding: ProposedValue | undefined, max = 400, value = finding?.value) {
    if (!finding || !value?.trim()) return undefined;
    const ids = sourceIds(finding.basis);
    return ids.length ? { value: value.trim().replace(/\s+/g, " ").slice(0, max), sourceIds: ids } : undefined;
  }

  function verified(field: keyof typeof selection, finding: ProposedValue | undefined, max = 400) {
    if (conflicted(field) || !finding || !hasHighConfidenceEvidence(finding.basis)) return undefined;
    return sourced(finding, max);
  }

  function verifiedLink(field: "linkedInUrl" | "github" | "x" | "websiteUrl" | "companyWebsite") {
    const finding = selection[field];
    const url = publicUrl(finding?.value);
    if (conflicted(field) || !finding || !hasHighConfidenceEvidence(finding.basis) || !url || url.length > 400) return undefined;
    return sourced(finding, 400, url);
  }

  const workSources = lead.sources.map(({ id }) => id);
  const name = verified("name", selection.name, 140) ?? { value: lead.name, sourceIds: sourceIds(result.identity.basis) };
  const company = verified("currentCompany", selection.currentCompany, 140);
  const companyRole = company && verified("companyRole", selection.companyRole);
  const employer = verified("employer", selection.employer);
  // The title describes the current employer. Keep any separately sourced company role in the note.
  const title = verified("jobTitle", selection.jobTitle);
  const summary = verified("summary", selection.summary, 1400) ?? {
    value: `${name.value} is listed as first author of “${lead.sources[0].label}”.${employer ? ` Current employer: ${employer.value}.` : ""}`.slice(0, 1400),
    sourceIds: [...new Set([...workSources, ...(employer?.sourceIds ?? [])])].slice(0, 6),
  };
  const entries = [
    companyRole && { ...companyRole, value: `Role at ${company.value}: ${companyRole.value}`.slice(0, 400) },
    employer && { ...employer, value: `Current employer: ${employer.value}`.slice(0, 400) },
    ...(["employment", "education", "priorVentures"] as const).flatMap((field) =>
      (selection[field] ?? []).map((item) => verified(field, item))),
  ];
  const gaps = result.conflicts.map((conflict) => ({
    kind: "evidence_gap" as const,
    detail: (typeof conflict === "string" ? conflict : conflict.description).slice(0, 400),
    sourceIds: typeof conflict === "string" ? [] : sourceIds(conflict.basis),
  }));
  const profile = founderProfileSchema.parse({
    personalDetails: {
      name, identityMatch: "matched", jobTitle: title,
      linkedInUrl: verifiedLink("linkedInUrl"),
      githubUrl: verifiedLink("github"),
      xUrl: verifiedLink("x"),
      websiteUrl: verifiedLink("websiteUrl"),
      notes: entries.filter((entry) => entry !== undefined).slice(0, 6),
    },
    companyDetails: company ? { name: company, websiteUrl: verifiedLink("companyWebsite") } : null,
    aiAssessment: {
      summary: summary.value, summarySourceIds: summary.sourceIds,
      highlights: (selection.notableProjects ?? []).map((item) => verified("notableProjects", item)).filter(Boolean).slice(0, 6),
      lows: gaps.slice(0, 6),
      recommendation: { action: "NEEDS_RESEARCH", reason: "Partner review is pending.", sourceIds: [], nextStep: "Review the person in Twenty." },
    },
    sources,
  });
  return profile;
}

const mappings = {
  jobTitle: { crm: "jobTitle", profile: "jobTitle" },
  linkedInUrl: { crm: "linkedinLink", profile: "linkedInUrl" },
  github: { crm: "githubLink", profile: "githubUrl" },
  x: { crm: "xLink", profile: "xUrl" },
  websiteUrl: { crm: "personalWebsite", profile: "websiteUrl" },
} as const;

export async function prepareScoutImport(lead: ScoutLead, result: PersonEnrichmentResult) {
  if (result.status !== "completed") return { held: result.message } as const;
  if (result.identity.status !== "matched" || !hasHighConfidenceEvidence(result.identity.basis) ||
    !citesSeparateEvidence(result.identity.basis, lead) || result.conflicts.some((item) =>
      typeof item === "string" || item.field === "identity" || item.field === "other" || item.field === "name")) {
    return { held: "Identity needs independent corroboration." } as const;
  }

  const profile = prepareProfile(lead, result);
  const { founder, company } = profileIdentity(profile);
  const details = profile.personalDetails;
  founder.githubUrl = details.githubUrl?.value;
  founder.xUrl = details.xUrl?.value;
  founder.websiteUrl = details.websiteUrl?.value;
  founder.publishedName = lead.name;
  const personId = scoutRecordId("scout-person", normalizeName(lead.name));
  const id = scoutRecordId(personId, `scout-paper-${lead.paperId}`);
  const matches = await findPeople(founder, true);
  const others = matches.filter((person) => person.id !== personId);
  if (others.length) return {
    held: "Possible existing Person. Review the match before importing.", matches: others, summary: profile.aiAssessment.summary,
  } as const;
  const person = matches.find((match) => match.id === personId) ?? await getRecord("person", personId, true);
  if (person && await scoutApprovalIsLinked(id)) return { held: "This paper is already linked in Twenty.", matches: [person] } as const;
  if (person && !sameScoutIdentity(person, details)) return { held: "The saved Person’s identity needs review.", matches: [person] } as const;

  const companies = company ? await findCompanies(company) : [];
  const companyDomain = domainOf(company?.website);
  const [companyRecord] = companies.filter(({ domainName }) => companyDomain && domainOf(linkValue(domainName)) === companyDomain);
  const singleMatch = companies.length === 1 && (!companyDomain || !domainOf(linkValue(companies[0].domainName))) ? companies[0] : null;
  const currentCompany = companies.length === 1 ? companyRecord ?? singleMatch : null;
  const companyId = company && !companies.length ? scoutRecordId("scout-company", normalizeName(company.name)) : undefined;
  const current = {
    ...result.input,
    jobTitle: person?.jobTitle?.trim() || undefined,
    linkedInUrl: linkValue(person?.linkedinLink),
    github: linkValue(person?.githubLink),
    x: linkValue(person?.xLink),
    websiteUrl: linkValue(person?.personalWebsite),
  };
  const access = await getScoutPersonAccess();
  const fields = selectEnrichmentFields(current, result).flatMap((field) => {
    if (field === "name") return [];
    const mapping = mappings[field];
    if (!(person ? access.update : access.create).has(mapping.crm)) return [];
    const finding = details[mapping.profile];
    return finding ? [{ field: mapping.crm, label: enrichmentProfileFields[field], value: finding.value, sourceId: finding.sourceIds[0] }] : [];
  });
  return { approval: makeApproval(profile, { person, companyRecord: currentCompany }, { id, personId, companyId, publishedName: lead.name, fields }) } as const;
}

function sameScoutIdentity(person: CrmPerson, details: ReturnType<typeof prepareProfile>["personalDetails"]) {
  return (["linkedInUrl", "github", "x", "websiteUrl"] as const).every((field) => {
    const { crm, profile } = mappings[field];
    const saved = linkValue(person[crm]);
    const proposed = details[profile]?.value;
    return !saved || !proposed || sameProfileValue(field, saved, proposed);
  });
}
