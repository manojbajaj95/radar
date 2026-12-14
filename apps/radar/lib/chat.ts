import type { UIMessage } from "ai";
import { z } from "zod";
import { founderProfileSchema, type Brief, type CompanyCandidate, type FounderSubject, type Source } from "./review";

export type LegacyProfile = {
  founder: string | FounderSubject;
  company: string | CompanyCandidate | null;
  brief: Brief;
  sources: Source[];
};

export const savedResearchReviewSchema = z.object({
  person: z.object({ id: z.string(), name: z.string() }),
  reviewId: z.uuid(),
  personUrl: z.string(),
  profile: founderProfileSchema,
});

export const chatResearchSchema = z.discriminatedUnion("kind", [
  savedResearchReviewSchema.extend({ kind: z.literal("brief") }),
  z.object({ kind: z.literal("clarification"), question: z.string() }),
  z.object({ kind: z.literal("answer"), reply: z.string() }),
]);

const researchActivitySchema = z.array(z.object({
  id: z.number().int(),
  tool: z.enum(["crm_search_person", "public_people_search", "web_search", "get_linkedin_profile", "exa_enrich_person", "crm_save_person", "exa_deep_research", "crm_save_founder_review"]),
  status: z.enum(["running", "completed", "failed"]),
  detail: z.string().max(120).optional(),
  results: z.array(z.object({
    title: z.string(), url: z.httpUrl(), excerpt: z.string().optional(),
  })).optional(),
}));

export const chatDataSchemas = { research: chatResearchSchema, activity: researchActivitySchema };
export type ResearchActivity = z.infer<typeof researchActivitySchema>[number];
export type FounderChatMessage = UIMessage<unknown, {
  research: z.infer<typeof chatResearchSchema>;
  activity: ResearchActivity[];
}>;
