import { createHash, randomUUID } from "node:crypto";
import { enrichmentProfileFields, selectEnrichmentFields, type CompletedPersonEnrichment, type EnrichmentProfileField } from "@boldcap/research";

import { actions, actionLabels, type Brief, type CompanyCandidate, type FounderProfile, type FounderSubject, type PreviewRecord, type Source } from "../review.ts";
import { RequestError } from "./request.ts";
import {
  domainOf, ensureRecord, findCompanies, findPeople, getRecord, getScoutPersonAccess, linkValue, nameOf, profileIdentity,
  publicUrl, splitName, updateRecord, type CrmCompany, type CrmPerson,
} from "./twenty.ts";

type PersonDecisionKind = typeof actions[number];
type Write = { field: string; label: string; value: string; sourceId?: string };
type Target = { id: string; name: string; create: boolean; changes: Write[] };

type ApprovalTargets = {
  id: string;
  person: Target;
  company: Target | null;
  identityLink: string;
  founderInput: FounderSubject;
  companyInput: CompanyCandidate | null;
  reviewedAt: string;
  scout?: true;
};

export type LegacyApproval = ApprovalTargets & { brief: Brief; sources: Source[] };
export type Approval = ApprovalTargets & { profile: FounderProfile };

type ScoutApproval = {
  id: string;
  personId: string;
  companyId?: string;
  publishedName: string;
  fields: Write[];
};

function profileChanges(person: CrmPerson | null, { personalDetails, sources }: FounderProfile): Write[] {
  const evidence = new Map(sources.map((source) => [source.id, source]));
  const identitySource = sources.find((source) => source.kind === "web" && source.url);
  if (!identitySource?.url || personalDetails.identityMatch !== "matched") return [];
  const fields: CompletedPersonEnrichment["proposedFields"] = {};
  const ids: Partial<Record<EnrichmentProfileField, string>> = {};
  for (const field of ["jobTitle", "linkedInUrl"] as const) {
    const proposal = personalDetails[field];
    if (!proposal) continue;
    const value = field === "jobTitle" ? proposal.value : publicUrl(proposal.value);
    if (!value) continue;
    const source = proposal.sourceIds.map((id) => evidence.get(id)).find((entry) => entry?.kind === "web" && entry.url && (
      field === "jobTitle" ? entry.excerpt.toLowerCase().includes(value.toLowerCase())
        : publicUrl(entry.url) === value || entry.excerpt.includes(proposal.value)
    ));
    if (!source?.url) continue;
    fields[field] = { value, basis: { confidence: "high", citations: [{ url: source.url, title: source.label, excerpts: [source.excerpt] }], reasoning: null } };
    ids[field] = source.id;
  }
  const approvedFields = selectEnrichmentFields({
    jobTitle: person?.jobTitle?.trim() || undefined,
    linkedInUrl: linkValue(person?.linkedinLink),
  }, {
    status: "completed",
    input: {},
    runId: "",
    researchedAt: "",
    identity: { status: "matched", basis: { citations: [{ url: identitySource.url, title: identitySource.label, excerpts: [identitySource.excerpt] }], confidence: "high", reasoning: null } },
    proposedFields: fields,
    conflicts: [],
  });
  return approvedFields.flatMap((field) => {
    const value = fields[field]?.value;
    if (!value || (field !== "jobTitle" && field !== "linkedInUrl")) return [];
    return [{ field: field === "jobTitle" ? field : "linkedinLink", label: enrichmentProfileFields[field], value, sourceId: ids[field] }];
  });
}

export function makeApproval(
  profile: FounderProfile,
  { person: personRecord, companyRecord }: { person: CrmPerson | null; companyRecord: CrmCompany | null },
  scout?: ScoutApproval,
): Approval {
  const { founder, company } = profileIdentity(profile);
  if (scout) {
    founder.githubUrl = profile.personalDetails.githubUrl?.value;
    founder.xUrl = profile.personalDetails.xUrl?.value;
    founder.websiteUrl = profile.personalDetails.websiteUrl?.value;
    founder.publishedName = scout.publishedName;
  }
  const companyName = companyRecord?.name ?? company?.name;
  const companyTarget: Target | null = companyName && (!scout || scout.companyId || companyRecord) ? {
    id: companyRecord?.id ?? scout?.companyId ?? randomUUID(),
    name: companyName,
    create: !companyRecord,
    changes: [],
  } : null;
  const website = publicUrl(company?.website);
  if (companyTarget && website && !linkValue(companyRecord?.domainName)) {
    companyTarget.changes.push({ field: "domainName", label: "Website", value: website, sourceId: company?.sourceId || undefined });
  }
  const companyLinkedIn = profile.companyDetails?.linkedInUrl;
  const linkedin = publicUrl(companyLinkedIn?.value);
  if (companyTarget && linkedin && companyLinkedIn && !linkValue(companyRecord?.linkedinLink)) {
    const source = profile.sources.find((entry) => entry.kind === "web" && companyLinkedIn.sourceIds.includes(entry.id)
      && (publicUrl(entry.url) === linkedin || entry.excerpt.includes(companyLinkedIn.value)));
    if (source) companyTarget.changes.push({ field: "linkedinLink", label: "LinkedIn", value: linkedin, sourceId: source.id });
  }
  const personName = personRecord ? nameOf(personRecord) : founder.name;
  const personChanges = scout ? [...scout.fields] : profileChanges(personRecord, profile);
  if (companyTarget && !personRecord?.companyId) {
    personChanges.push({ field: "companyId", label: "Company", value: companyTarget.name });
  }
  return {
    id: scout?.id ?? randomUUID(),
    person: { id: personRecord?.id ?? scout?.personId ?? randomUUID(), name: personName, create: !personRecord, changes: personChanges },
    company: companyTarget,
    identityLink: linkValue(personRecord?.linkedinLink),
    founderInput: founder,
    companyInput: companyTarget ? company : null,
    profile,
    reviewedAt: new Date().toISOString(),
    ...(scout && { scout: true }),
  };
}

function showTarget(target: Target): PreviewRecord {
  return {
    id: target.id,
    name: target.name,
    operation: target.create ? "Create" : target.changes.length ? "Update" : "Keep",
    fields: target.changes.map(({ label, value, sourceId }) => ({ label, value, sourceId })),
  };
}

export function preview(proposal: Approval) {
  return { person: showTarget(proposal.person), company: proposal.company && showTarget(proposal.company) };
}

function relatedId(id: string, relation: string, version: 4 | 8) {
  const bytes = createHash("sha256").update(`${id}:${relation}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | (version << 4);
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export function scoutRecordId(id: string, relation: string) {
  return relatedId(id, relation, 4);
}

function markdown(value: string) {
  return value.replace(/\s+/g, " ").replace(/[\\`*_[\]<>~&!{}|#]/g, "\\$&");
}

function legacyNoteText(proposal: LegacyApproval, actor: string, decision: PersonDecisionKind, rationale: string) {
  const { brief, sources } = proposal;
  const cites = (ids: string[]) => ids.map((id) => `[${id}]`).join(" ");
  return [
    `# Founder review · ${markdown(proposal.person.name)}`,
    `Assessed ${proposal.reviewedAt} · Approved by ${markdown(actor)}`,
    proposal.company ? `Company considered: ${markdown(proposal.company.name)}` : "",
    "## Founder journey",
    markdown(brief.journey),
    ...brief.highlights.map((highlight) => `- ${highlight.date ? `${markdown(highlight.date)} · ` : ""}${markdown(highlight.detail)} ${cites(highlight.sourceIds)}`),
    "## Assessment",
    `Founder evidence: ${markdown(brief.founderAssessment)}`,
    `Opportunity context: ${markdown(brief.opportunityContext)}`,
    `Model recommendation: **${actionLabels[brief.recommendation]}** · ${markdown(brief.reason)} ${cites(brief.reasonSourceIds)}`,
    `Suggested next step: ${markdown(brief.nextStep)}`,
    ...brief.gaps.map((gap) => `- Open question: ${markdown(gap)}`),
    "## Partner decision",
    `**${actionLabels[decision]}** · ${markdown(rationale)}`,
    ...brief.fields.filter(({ field }) => field !== "jobTitle" && field !== "linkedInUrl")
      .map(({ field, value, sourceId }) => `- ${enrichmentProfileFields[field]}: ${markdown(value)} [${sourceId}]`),
    "## Sources",
    ...sources.map((source) => `- ${source.id} · ${source.url ? `[${markdown(source.label)}](<${source.url}>)` : markdown(source.label)}${source.kind === "web" ? "" : ` · ${markdown(source.excerpt)}`}`),
  ].filter(Boolean).join("\n\n");
}

function noteText({ profile, person, reviewedAt, scout }: Approval, actor: string) {
  const { personalDetails, companyDetails, aiAssessment, sources } = profile;
  const { recommendation } = aiAssessment;
  const evidence = (value: string, ids: string[]) => [markdown(value), ...ids.map((id) => `[${id}]`)].join(" ");
  return [
    `# ${scout ? "Scout profile" : "Founder review"} · ${markdown(person.name)}`,
    `Assessed ${reviewedAt} · Approved by ${markdown(actor)}`,
    companyDetails ? `Company considered: ${evidence(companyDetails.name.value, companyDetails.name.sourceIds)}` : "",
    personalDetails.jobTitle ? `Job title: ${evidence(personalDetails.jobTitle.value, personalDetails.jobTitle.sourceIds)}` : "",
    personalDetails.founderRole ? `Founder role: ${evidence(personalDetails.founderRole.value, personalDetails.founderRole.sourceIds)}` : "",
    personalDetails.linkedInUrl ? `LinkedIn: ${evidence(personalDetails.linkedInUrl.value, personalDetails.linkedInUrl.sourceIds)}` : "",
    personalDetails.githubUrl ? `GitHub: ${evidence(personalDetails.githubUrl.value, personalDetails.githubUrl.sourceIds)}` : "",
    personalDetails.xUrl ? `X: ${evidence(personalDetails.xUrl.value, personalDetails.xUrl.sourceIds)}` : "",
    personalDetails.websiteUrl ? `Personal website: ${evidence(personalDetails.websiteUrl.value, personalDetails.websiteUrl.sourceIds)}` : "",
    companyDetails?.industry ? `Industry: ${evidence(companyDetails.industry.value, companyDetails.industry.sourceIds)}` : "",
    companyDetails?.websiteUrl ? `Company website: ${evidence(companyDetails.websiteUrl.value, companyDetails.websiteUrl.sourceIds)}` : "",
    companyDetails?.linkedInUrl ? `Company LinkedIn: ${evidence(companyDetails.linkedInUrl.value, companyDetails.linkedInUrl.sourceIds)}` : "",
    personalDetails.notes.length ? "## Personal notes" : "",
    ...personalDetails.notes.map(({ value, sourceIds }) => `- ${evidence(value, sourceIds)}`),
    scout ? "## Research summary" : "## AI assessment",
    evidence(aiAssessment.summary, aiAssessment.summarySourceIds ?? []),
    aiAssessment.highlights.length ? "### Highlights" : "",
    ...aiAssessment.highlights.map(({ value, sourceIds }) => `- ${evidence(value, sourceIds)}`),
    aiAssessment.careerPeaks?.length ? "### Career peaks" : "",
    ...(aiAssessment.careerPeaks ?? []).map(({ value, sourceIds }) => `- ${evidence(value, sourceIds)}`),
    aiAssessment.lows.length ? "### Lows" : "",
    ...aiAssessment.lows.map(({ kind, detail, sourceIds }) => `- ${kind === "risk" ? "Risk" : "Evidence gap"} · ${evidence(detail, sourceIds)}`),
    ...(scout ? [] : [
      "### Recommendation",
      `**${actionLabels[recommendation.action]}** · ${evidence(recommendation.reason, recommendation.sourceIds)}`,
      `Suggested next step: ${markdown(recommendation.nextStep)}`,
    ]),
    "## Sources",
    ...sources.map((source) => `- ${source.id} · ${source.url ? `[${markdown(source.label)}](<${source.url}>)` : markdown(source.label)}${source.kind === "web" ? "" : ` · ${markdown(source.excerpt)}`}`),
  ].filter(Boolean).join("\n\n");
}

function fieldValue(change: Write, companyId: string | undefined) {
  if (change.field === "companyId") return companyId;
  return change.field === "jobTitle" ? change.value : { primaryLinkUrl: change.value };
}

function checkChanges(record: CrmPerson | CrmCompany, target: Target, companyId: string | undefined) {
  const data: Record<string, unknown> = {};
  for (const change of target.changes) {
    const current = record[change.field as keyof typeof record] as unknown;
    const previous = current && typeof current === "object" ? linkValue(current as Parameters<typeof linkValue>[0]) : current;
    const approved = change.field === "companyId" ? companyId : change.value;
    if (previous === approved || (
      change.field === "domainName" && typeof previous === "string" && domainOf(previous) === domainOf(change.value)
    )) continue;
    if (typeof previous === "string" ? previous.trim() : previous) {
      throw new RequestError(`${change.label} changed in Twenty. Start a new review before applying updates.`, 409);
    }
    data[change.field] = fieldValue(change, companyId);
  }
  return data;
}

function checkRecord(target: Target, record: CrmPerson | CrmCompany | null) {
  if (!record && !target.create) throw new RequestError("A selected CRM record is unavailable. Start a new review.", 409);
  if (record && (typeof record.name === "string" ? record.name : nameOf(record as CrmPerson)) !== target.name) {
    throw new RequestError("A selected CRM record was renamed. Start a new review.", 409);
  }
}

type Actor = { origin: string; email: string };

export function applyApproval(proposal: Approval, actor: Actor) {
  return saveApproval(proposal, actor, noteText(proposal, actor.email));
}

export async function scoutApprovalIsLinked(id: string) {
  return Boolean(await getRecord("noteTarget", scoutRecordId(id, "person-target")));
}

export async function applyLegacyApproval(proposal: LegacyApproval, actor: Actor, decision: PersonDecisionKind, rationale: string) {
  const saved = await saveApproval(proposal, actor, legacyNoteText(proposal, actor.email, decision, rationale));
  return { ...saved, decision };
}

async function saveApproval(proposal: ApprovalTargets, actor: Actor, body: string) {
  const { person, company } = proposal;
  const childId = (relation: string) => relatedId(proposal.id, relation, proposal.scout ? 4 : 8);
  const noteId = childId("note");
  const verifyBody = (note: Awaited<ReturnType<typeof getRecord<"note">>>) => {
    if (note?.bodyV2?.markdown?.trim() !== body.trim()) {
      throw new RequestError("This review already has a different recorded approval.", 409);
    }
  };
  const [personRecord, companyRecord, savedNote] = await Promise.all([
    getRecord("person", person.id, proposal.scout),
    company ? getRecord("company", company.id) : null,
    getRecord("note", noteId),
  ]);
  if (savedNote) {
    // Scout IDs are stable across runs. Preserve the approved note and resume a missing link.
    if (!proposal.scout || !personRecord) verifyBody(savedNote);
  }
  else {
    checkRecord(person, personRecord);
    if (company) checkRecord(company, companyRecord);
    if (personRecord && proposal.identityLink && proposal.identityLink !== linkValue(personRecord.linkedinLink)) {
      throw new RequestError("The founder’s LinkedIn profile changed in Twenty. Start a new review.", 409);
    }
    if (!personRecord && (await findPeople(proposal.founderInput, proposal.scout)).some(({ id }) => id !== person.id)) {
      throw new RequestError("A possible duplicate Person appeared in Twenty. Ask for a fresh review.", 409);
    }
    if (company && !companyRecord && proposal.companyInput && (await findCompanies(proposal.companyInput)).some(({ id }) => id !== company.id)) {
      throw new RequestError("A possible duplicate Company appeared in Twenty. Ask for a fresh review.", 409);
    }
    const personData = personRecord ? checkChanges(personRecord, person, company?.id) :
      Object.fromEntries(person.changes.map((change) => [change.field, fieldValue(change, company?.id)]));
    if (company) {
      if (companyRecord) {
        const data = checkChanges(companyRecord, company, undefined);
        if (Object.keys(data).length && !await updateRecord("company", company.id, companyRecord.updatedAt, data)) {
          throw new RequestError("The Company changed while saving. Review it and retry.", 409);
        }
      } else await ensureRecord("company", company.id, { name: company.name, ...Object.fromEntries(company.changes.map((change) => [change.field, fieldValue(change, undefined)])) });
    }
    if (!personRecord) {
      const setNew = proposal.scout && (await getScoutPersonAccess()).create.has("investmentStatus");
      await ensureRecord("person", person.id, { name: splitName(person.name), ...personData, ...(setNew && { investmentStatus: "NEW" }) });
    } else if (Object.keys(personData).length && !await updateRecord("person", person.id, personRecord.updatedAt, personData)) {
      throw new RequestError("The Person changed while saving. Review it and retry.", 409);
    }
    await ensureRecord("note", noteId, { title: `Founder review · ${person.name}`, bodyV2: { markdown: body } });
    verifyBody(await getRecord("note", noteId));
  }
  await Promise.all([
    ensureRecord("noteTarget", childId("person-target"), { noteId, targetPersonId: person.id }),
    company && !proposal.scout ? ensureRecord("noteTarget", childId("company-target"), { noteId, targetCompanyId: company.id }) : null,
  ]);
  const { origin } = actor;
  return { id: person.id, companyId: company?.id ?? null, personUrl: `${origin}/object/person/${person.id}`, companyUrl: company && `${origin}/object/company/${company.id}`, noteUrl: `${origin}/object/note/${noteId}` };
}
