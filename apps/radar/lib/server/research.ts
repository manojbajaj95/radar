import { founderProfileSchema, type FounderProfile, type FounderProfileInput, type Source } from "@/lib/review";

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
