import type { SubjectRef, Timestamp } from './subjects.js';

export type ThesisCriterion = {
  id: string;
  label: string;
  description: string;
  weight: number;
};

// These contracts describe policy; no fund criteria or weights are assumed here.
export type ThesisVersion = {
  id: string;
  version: number;
  createdAt: Timestamp;
  createdById: string;
  hardConstraints: { id: string; label: string; description: string }[];
  criteria: ThesisCriterion[];
  hypotheses: string[];
} & (
  | { status: 'draft'; approvedById: null; approvedAt: null }
  | { status: 'approved' | 'retired'; approvedById: string; approvedAt: Timestamp }
);

export type CriterionAssessment = {
  criterionId: string;
  score: number | null;
  explanation: string;
  assertionIds: string[];
  unknowns: string[];
};

export type Assessment = {
  id: string;
  subject: SubjectRef;
  evidenceSnapshotId: string;
  thesisVersionId: string;
  modelVersion: string | null;
  createdAt: Timestamp;
  jobRunId: string | null;
  eligibility: {
    outcome: 'eligible' | 'ineligible' | 'unknown';
    constraintResults: { constraintId: string; outcome: 'pass' | 'fail' | 'unknown'; explanation: string; assertionIds: string[] }[];
  };
  /** Rubric scores (0–100), not investment success probabilities. Null means unevidenced. */
  thesisFit: number | null;
  opportunityQuality: number | null;
  dealReadiness: number | null;
  evidenceCoverage: { evidencedCriteria: number; totalCriteria: number; missingnessPolicy: string };
  criteria: CriterionAssessment[];
  explanation: string;
  unknowns: string[];
  contradictions: string[];
  recommendedNextStep: string;
};
