import { createHash } from "node:crypto";
import { readPersonResearchContext } from "@boldcap/ingestion/person-research";
import { readFounderReview, saveFounderReview } from "@boldcap/ingestion/founder-reviews";
import { researchBriefSchema, type ResearchBrief } from "@boldcap/domain/research-brief";
import { actionLabels, founderProfileSchema, type Source } from "@/lib/review";
import { RequestError } from "./request";

const personStatusByAction = { MUST_MEET: "must_meet", MEET: "meet", WATCH: "watch", PASS: "pass", NEW: "new" } as const;

export function researchReviewId(requestId: string, intake: object) {
  const hash = createHash("sha256").update(JSON.stringify({ requestId, ...intake })).digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function prepareResearchBrief(person: { id: string; name: string }, output: ResearchBrief, sources: Source[]) {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const known = (ids: string[]) => [...new Set(ids)].filter((id) => byId.has(id));
  const profileSummary = output.profileSummary.map((item) => ({ ...item, sourceIds: known(item.sourceIds) })).filter((item) => item.sourceIds.length);
  const hasWebEvidence = (ids: string[]) => ids.some((id) => {
    const source = byId.get(id);
    return source?.kind === "web" && !!source.excerpt;
  });
  const strengths = output.strengths.map((item) => ({ ...item, sourceIds: known(item.sourceIds) }))
    .filter((item) => hasWebEvidence(item.sourceIds));
  const recommendation = { ...output.recommendation, sourceIds: known(output.recommendation.sourceIds) };
  if (recommendation.action === "WATCH" ? !recommendation.revisitTrigger :
    !hasWebEvidence(recommendation.sourceIds)) {
    throw new RequestError("The assessment did not include enough support for its recommendation. Retry the research.", 502);
  }

  const brief = researchBriefSchema.parse({
    ...output, profileSummary, strengths, recommendation,
  });
  const cited = new Set([
    ...brief.recommendation.sourceIds,
    ...[...brief.profileSummary, ...brief.strengths].flatMap((item) => item.sourceIds),
  ]);
  return founderProfileSchema.parse({
    personalDetails: { name: { value: person.name, sourceIds: [] }, identityMatch: "matched", notes: [] },
    companyDetails: null,
    aiAssessment: {
      summary: brief.profileSummary.map(({ text }) => text).join(" ").slice(0, 1400) || `Public profile selected for ${person.name}.`,
      highlights: [],
      lows: [],
      recommendation: {
        action: recommendation.action === "NEW" ? "NEEDS_RESEARCH" : recommendation.action,
        reason: recommendation.reason.slice(0, 750), sourceIds: recommendation.sourceIds,
        nextStep: (recommendation.revisitTrigger ?? brief.nextQuestions[0] ?? actionLabels[recommendation.action]).slice(0, 400),
      },
    },
    researchBrief: brief,
    sources: [...byId.values()].filter(({ id }) => cited.has(id)),
  });
}

export async function readSavedResearchReview(database: string, reviewId: string) {
  const row = readFounderReview(database, reviewId);
  return decodeSavedResearchReview(row, reviewId);
}

function decodeSavedResearchReview(row: { personId: string; name: string; profileJson: string } | null | undefined, reviewId: string) {
  if (!row) return;
  const profile = founderProfileSchema.parse(JSON.parse(row.profileJson));
  if (!profile.researchBrief) return;
  const person = { id: row.personId, name: row.name };
  return { person, reviewId, personUrl: `/people?person=${encodeURIComponent(person.id)}#review-${reviewId}`, profile };
}

export async function saveResearchReview(database: string, personId: string, reviewId: string, brief: ResearchBrief, sources: Source[], batchLease?: number) {
  const { id, name } = readPersonResearchContext(database, personId);
  const profile = prepareResearchBrief({ id, name }, brief, sources);
  const recommendation = profile.researchBrief?.recommendation;
  const now = new Date().toISOString();
  const review = {
    id: reviewId, batchLease,
    pipelineChange: recommendation?.sourceIds.length
      ? { stage: personStatusByAction[recommendation.action], feedback: recommendation.reason }
      : undefined,
    reviewedAt: now, approvedAt: now, approvedBy: "Radar research agent", profileJson: JSON.stringify(profile),
  };
  saveFounderReview(database, { ...review, target: { id, create: false }, existingPersonOnly: true });
  const saved = await readSavedResearchReview(database, reviewId);
  if (!saved || saved.person.id !== personId) throw new RequestError("The review ID belongs to another review.", 409);
  return saved;
}
