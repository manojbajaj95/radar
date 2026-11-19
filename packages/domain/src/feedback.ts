import type { JsonValue, SubjectRef, Timestamp } from './subjects.js';

/** Attributed feedback is preserved separately from evidence and final decisions. */
export type FeedbackEvent = {
  id: string;
  subject: SubjectRef;
  assessmentId: string;
  actorId: string;
  createdAt: Timestamp;
  rationale: string;
  supersedesFeedbackId: string | null;
} & (
  | { type: 'factual_correction'; assertionId: string; proposedValue: JsonValue; sourceIds: string[] }
  | { type: 'criterion_disagreement'; criterionId: string; proposedScore: number | null }
  | { type: 'deal_context'; category: 'valuation' | 'timing' | 'allocation' | 'portfolio' | 'other' }
  | { type: 'preference'; criterionId: string; preference: string }
);
