import { sameProfileValue } from "@boldcap/research";

import { founderProfileSchema, type AssessmentView, type FounderProfile, type FounderProfileInput, type Source } from "@/lib/review";
import { makeApproval, preview } from "./approval";
import { RequestError } from "./request";
import { seal } from "./review-token";
import { domainOf, findCompanies, findPeople, linkValue, profileIdentity } from "./twenty";
import { workspace } from "./twenty-cli";

export async function lookupFounder(profile: FounderProfile) {
  const { founder, company } = profileIdentity(profile);
  const [people, companies] = await Promise.all([findPeople(founder), company ? findCompanies(company) : []]);
  const matchingProfile = people.filter((person) =>
    founder.linkedInUrl && linkValue(person.linkedinLink) &&
    sameProfileValue("linkedInUrl", founder.linkedInUrl, linkValue(person.linkedinLink)));
  const matchingEmployer = people.filter((person) => company &&
    person.company?.name.toLowerCase() === company.name.toLowerCase());
  const person = (matchingProfile.length === 1 ? matchingProfile[0] : undefined) ??
    (matchingEmployer.length === 1 ? matchingEmployer[0] : undefined) ??
    (people.length === 1 ? people[0] : null);
  const matchingDomain = companies.filter((record) => company?.website && domainOf(company.website) === domainOf(linkValue(record.domainName)));
  const companyRecord = (matchingDomain.length === 1 ? matchingDomain[0] : undefined) ??
    (companies.length === 1 ? companies[0] : null);
  const crmLinkedIn = linkValue(person?.linkedinLink);
  if (founder.linkedInUrl && crmLinkedIn && !sameProfileValue("linkedInUrl", founder.linkedInUrl, crmLinkedIn)) {
    throw new RequestError("The founder’s LinkedIn and the closest Twenty record disagree. Share the correct public profile to resolve it.");
  }
  const crmDomain = domainOf(linkValue(companyRecord?.domainName));
  if (domainOf(company?.website) && crmDomain && domainOf(company?.website) !== crmDomain) {
    throw new RequestError("The supplied company website differs from the closest Twenty record. Share the company’s canonical site to resolve it.");
  }
  return { person, companyRecord, ambiguous: (!person && people.length > 0) || (!companyRecord && companies.length > 0) };
}

export async function prepareFounderReview(
  profile: FounderProfile,
  matches: Awaited<ReturnType<typeof lookupFounder>>,
): Promise<AssessmentView> {
  if (matches.ambiguous || profile.aiAssessment.recommendation.action === "NEEDS_RESEARCH") {
    throw new RequestError("This review is missing the evidence or CRM match needed for a proposal.");
  }
  const proposal = makeApproval(profile, matches);
  const actor = await workspace();
  return { profile, token: await seal(proposal, actor.email, "crm-approval"), preview: preview(proposal) };
}

export function buildFounderProfile(input: FounderProfileInput, sources: Source[]): FounderProfile {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const cited = new Set<string>();
  function knownIds(ids: string[]) {
    const known = [...new Set(ids)].filter((id) => byId.has(id));
    for (const id of known) cited.add(id);
    return known;
  }
  function details<T extends { name: Evidence; notes?: Evidence[] }>(section: T): T {
    return Object.fromEntries(Object.entries(section).flatMap(([key, value]) => {
      if (key === "identityMatch") return [[key, value]];
      if (key === "notes") return [[key, (value as Evidence[]).map(withCitations).filter(hasCitations)]];
      const entry = withCitations(value as Evidence);
      return key === "name" || hasCitations(entry) ? [[key, entry]] : [];
    })) as T;
  }
  type Evidence = { value: string; sourceIds: string[] };
  const withCitations = (entry: Evidence) => ({ ...entry, sourceIds: knownIds(entry.sourceIds) });
  const hasCitations = (entry: { sourceIds: string[] }) => entry.sourceIds.length > 0;

  const personalDetails = details(input.personalDetails);
  const companyDetails = input.companyDetails && details(input.companyDetails);
  const aiAssessment = input.aiAssessment;
  const recommendation = { ...aiAssessment.recommendation, sourceIds: knownIds(aiAssessment.recommendation.sourceIds) };
  if (personalDetails.identityMatch !== "matched" || !recommendation.sourceIds.some((id) => byId.get(id)?.kind === "web")) {
    recommendation.action = "NEEDS_RESEARCH";
    recommendation.reason = personalDetails.identityMatch === "unclear"
      ? "Public evidence did not establish the founder’s identity with enough confidence."
      : "The proposed recommendation needs cited public evidence.";
    recommendation.nextStep = "Provide a public profile or another source that connects this founder to the work described.";
  }
  return founderProfileSchema.parse({
    personalDetails,
    companyDetails,
    aiAssessment: {
      summary: aiAssessment.summary,
      summarySourceIds: aiAssessment.summarySourceIds && knownIds(aiAssessment.summarySourceIds),
      highlights: aiAssessment.highlights.map(withCitations).filter(hasCitations),
      careerPeaks: aiAssessment.careerPeaks?.map(withCitations).filter((peak) =>
        peak.sourceIds.some((id) => byId.get(id)?.kind === "web")),
      lows: aiAssessment.lows.map((low) => ({ ...low, sourceIds: knownIds(low.sourceIds) }))
        .filter((low) => low.kind === "evidence_gap" || hasCitations(low)),
      recommendation,
    },
    sources: sources.filter(({ id, kind }) => cited.has(id) || kind === "scout"),
  });
}
