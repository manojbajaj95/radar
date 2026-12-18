import { z } from "zod";

const line = z.string().trim().min(1).max(1_000);
const sourceIds = z.array(z.string().max(64)).max(5);
const finding = z.object({ observation: line, read: line, sourceIds: sourceIds.min(1) });

export const founderReviewActions = ["MUST_MEET", "MEET", "WATCH", "PASS"] as const;

export const researchBriefSchema = z.object({
  profileSummary: z.array(z.object({ text: line, sourceIds: sourceIds.min(1) })).max(4),
  strengths: z.array(finding).max(4),
  nextQuestions: z.array(line).max(2),
  recommendation: z.object({
    action: z.enum([...founderReviewActions, "NEW"]),
    reason: line,
    sourceIds,
    revisitTrigger: line.nullable(),
  }),
});

export const savedResearchBriefSchema = researchBriefSchema.extend({
  concerns: z.array(finding).max(4).optional(),
  unknowns: z.array(line).max(4).optional(),
});

export type ResearchBrief = z.infer<typeof researchBriefSchema>;
export type SavedResearchBrief = z.infer<typeof savedResearchBriefSchema>;

export const reviewSourceSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["intro", "deck", "web", "crm", "scout"]),
  url: z.string().optional(),
  excerpt: z.string(),
});

export type ReviewSource = z.infer<typeof reviewSourceSchema>;
