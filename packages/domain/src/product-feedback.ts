import { z } from "zod";

export const feedbackTypes = { bug: "Bug", idea: "Idea", enhancement: "Enhancement", other: "Other" } as const;
export const feedbackStatuses = { backlog: "Backlog", in_progress: "In Progress", done: "Done" } as const;

const feedbackTypeSchema = z.enum(["bug", "idea", "enhancement", "other"]);
const feedbackStatusSchema = z.enum(["backlog", "in_progress", "done"]);

export type FeedbackStatus = z.infer<typeof feedbackStatusSchema>;
export type FeedbackType = z.infer<typeof feedbackTypeSchema>;

export type ProductFeedbackComment = { id: string; body: string; authorName: string; createdAt: string };
export type ProductFeedback = {
  id: string;
  type: FeedbackType;
  description: string;
  status: FeedbackStatus;
  authorName: string;
  createdAt: string;
  comments: ProductFeedbackComment[];
};

export const feedbackDescriptionLimit = 5000;
export const feedbackCommentLimit = 2000;

const id = z.uuid();
export const productFeedbackAction = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("submit"), type: feedbackTypeSchema, description: z.string().trim().min(1).max(feedbackDescriptionLimit) }),
  z.strictObject({ action: z.literal("comment"), id, body: z.string().trim().min(1).max(feedbackCommentLimit) }),
  z.strictObject({ action: z.literal("move"), id, status: feedbackStatusSchema, expectedStatus: feedbackStatusSchema }),
  z.strictObject({ action: z.literal("delete"), id }),
]);

export type ProductFeedbackAction = z.infer<typeof productFeedbackAction>;
