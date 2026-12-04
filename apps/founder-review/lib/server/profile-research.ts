import { createHash } from "node:crypto";
import type { D1Database } from "@cloudflare/workers-types";
import { readD1FounderReview, readD1PersonResearchContext, saveD1FounderReview } from "@boldcap/ingestion/d1-research";
import { readPersonResearchContext } from "@boldcap/ingestion/person-research";
import { readFounderReview, saveFounderReview } from "@boldcap/ingestion/founder-reviews";
import { researchBriefSchema, type ResearchBrief } from "@boldcap/domain/research-brief";
import { actionLabels, founderProfileSchema, type Source } from "@/lib/review";
import { RequestError } from "./request";

const personStatusByAction = { MEET: "meet", WATCH: "watch", PASS: "pass" } as const;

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
  const validateFindings = (items: typeof output.strengths) => items.map((item) => ({ ...item, sourceIds: known(item.sourceIds) }))
    .filter((item) => hasWebEvidence(item.sourceIds));
  const recommendation = { ...output.recommendation, sourceIds: known(output.recommendation.sourceIds) };
  if (recommendation.action === "WATCH" ? !recommendation.revisitTrigger :
    !hasWebEvidence(recommendation.sourceIds)) {
    throw new RequestError("The assessment did not include enough support for its recommendation. Retry the research.", 502);
  }

  const brief = researchBriefSchema.parse({
    ...output, profileSummary, strengths: validateFindings(output.strengths), concerns: validateFindings(output.concerns), recommendation,
  });
  const cited = new Set([
    ...brief.recommendation.sourceIds,
    ...[...brief.profileSummary, ...brief.strengths, ...brief.concerns].flatMap((item) => item.sourceIds),
  ]);
  return founderProfileSchema.parse({
    personalDetails: { name: { value: person.name, sourceIds: [] }, identityMatch: "matched", notes: [] },
    companyDetails: null,
    aiAssessment: {
      summary: brief.profileSummary.map(({ text }) => text).join(" ").slice(0, 1400) || `Public profile selected for ${person.name}.`,
      highlights: [],
      lows: [],
      recommendation: {
        action: recommendation.action, reason: recommendation.reason.slice(0, 750), sourceIds: recommendation.sourceIds,
        nextStep: (recommendation.revisitTrigger ?? brief.nextQuestions[0] ?? actionLabels[recommendation.action]).slice(0, 400),
      },
    },
    researchBrief: brief,
    sources: [...byId.values()].filter(({ id }) => cited.has(id)),
  });
}

export async function readSavedResearchReview(database: string | D1Database, reviewId: string) {
  const row = typeof database === "string" ? readFounderReview(database, reviewId) : await readD1FounderReview(database, reviewId);
  return decodeSavedResearchReview(row, reviewId);
}

function decodeSavedResearchReview(row: { personId: string; name: string; profileJson: string } | null | undefined, reviewId: string) {
  if (!row) return;
  const profile = founderProfileSchema.parse(JSON.parse(row.profileJson));
  if (!profile.researchBrief) return;
  const person = { id: row.personId, name: row.name };
  return { person, reviewId, personUrl: `/people?person=${encodeURIComponent(person.id)}#review-${reviewId}`, profile };
}

export async function saveResearchReview(database: string | D1Database, personId: string, reviewId: string, brief: ResearchBrief, sources: Source[]) {
  const { id, name } = typeof database === "string"
    ? readPersonResearchContext(database, personId) : await readD1PersonResearchContext(database, personId);
  const profile = prepareResearchBrief({ id, name }, brief, sources);
  const now = new Date().toISOString();
  const review = {
    id: reviewId,
    researchStatus: personStatusByAction[brief.recommendation.action],
    reviewedAt: now, approvedAt: now, approvedBy: "Radar research agent", profileJson: JSON.stringify(profile),
  };
  let saved;
  if (typeof database === "string") {
    saveFounderReview(database, { ...review, target: { id, create: false }, existingPersonOnly: true });
    saved = await readSavedResearchReview(database, reviewId);
  } else {
    const row = await saveD1FounderReview(database, { ...review, personId: id });
    saved = decodeSavedResearchReview(row, reviewId);
  }
  if (!saved || saved.person.id !== personId) throw new RequestError("The review ID belongs to another review.", 409);
  return saved;
}
