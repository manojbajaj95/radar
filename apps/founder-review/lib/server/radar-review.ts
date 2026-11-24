import { matchFounderReviewPerson } from "@boldcap/ingestion/founder-reviews";
import type { Person } from "@boldcap/domain/person";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { founderProfileSchema, type FounderProfile, type RadarReviewProposal } from "@/lib/review";
import { publicUrl } from "@/lib/server/public-url";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { RequestError } from "@/lib/server/request";
import { seal } from "@/lib/server/review-token";

export const localReviewer = "Local Radar reviewer";
export const radarApprovalSchema = z.object({
  id: z.uuid(),
  target: z.object({ id: z.string().min(1), create: z.boolean() }),
  reviewedAt: z.iso.datetime(),
  profile: founderProfileSchema,
});

export function founderReviewPerson(profile: FounderProfile): { person: Person; evidenceUrl: string } {
  const { personalDetails, aiAssessment, sources } = profile;
  const byId = new Map(sources.map((source) => [source.id, source]));
  const evidenceUrl = aiAssessment.recommendation.sourceIds
    .map((id) => byId.get(id))
    .map((source) => source?.kind === "web" ? publicUrl(source.url) : null)
    .find((url) => url !== null);
  if (personalDetails.identityMatch !== "matched" || aiAssessment.recommendation.action === "NEEDS_RESEARCH" || !evidenceUrl) {
    throw new RequestError("A supported identity and cited recommendation are required to save a review.");
  }

  const links: NonNullable<Person["links"]> = [];
  for (const [kind, field] of [
    ["linkedin", personalDetails.linkedInUrl],
    ["github", personalDetails.githubUrl],
    ["x", personalDetails.xUrl],
    ["personal-website", personalDetails.websiteUrl],
  ] as const) {
    if (!field) continue;
    const url = publicUrl(field.value);
    const evidenceUrls = [...new Set(field.sourceIds.flatMap((id) => {
      const source = byId.get(id);
      const url = source?.kind === "web" || source?.kind === "scout" ? publicUrl(source.url) : null;
      return url ? [url] : [];
    }))];
    if (url && evidenceUrls.length > 0) links.push({ kind, url, evidenceUrls });
  }

  return { person: { name: personalDetails.name.value, links }, evidenceUrl };
}

export function lookupRadarPerson(profile: FounderProfile) {
  const { person, evidenceUrl } = founderReviewPerson(profile);
  return matchFounderReviewPerson(radarDatabasePath(), person, evidenceUrl);
}

export async function prepareRadarReview(profile: FounderProfile, match: Awaited<ReturnType<typeof lookupRadarPerson>>): Promise<RadarReviewProposal> {
  if (match.kind !== "matched" && match.kind !== "new") {
    throw new RequestError("Resolve the Person match before saving this review.");
  }
  const target = match.kind === "matched"
    ? { id: match.person.id, create: false }
    : { id: randomUUID(), create: true };
  const savedProfile = {
    ...profile,
    sources: profile.sources.map((source) => source.kind === "intro" || source.kind === "deck" ? { ...source, excerpt: "" } : source),
  };
  const approval = { id: randomUUID(), reviewedAt: new Date().toISOString(), target, profile: savedProfile };
  return {
    target: { ...target, name: match.kind === "matched" ? match.person.name : profile.personalDetails.name.value },
    token: await seal(approval, localReviewer, "radar-review"),
  };
}
