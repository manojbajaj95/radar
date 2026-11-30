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

export type FounderChatMessage = UIMessage<unknown, { research: z.infer<typeof chatResearchSchema> }>;
