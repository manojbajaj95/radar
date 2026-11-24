import { z } from "zod";

export const MAX_PDF_BYTES = 4 * 1024 * 1024;
export const MAX_INTRO_LENGTH = 8_000;
export const actions = ["MEET", "WATCH", "PASS"] as const;
export const actionLabels = { MEET: "Meet", WATCH: "Watch", PASS: "Pass", NEEDS_RESEARCH: "Needs research" } as const;

const httpUrl = z.url({ protocol: /^https?$/ }).max(400);
const founderSubjectSchema = z.object({
  name: z.string().trim().min(1).max(140),
  linkedInUrl: httpUrl.nullable(),
  githubUrl: httpUrl.optional(),
  xUrl: httpUrl.optional(),
  websiteUrl: httpUrl.optional(),
  publishedName: z.string().trim().min(1).max(300).optional(),
});

const companyCandidateSchema = z.object({
  name: z.string().trim().min(1).max(140),
  website: httpUrl.nullable(),
  sourceId: z.string().max(32).nullable(),
});

const briefSchema = z.object({
  journey: z.string().trim().min(1).max(1400),
  highlights: z.array(z.object({
    date: z.string().max(60).nullable(),
    detail: z.string().trim().min(1).max(400),
    sourceIds: z.array(z.string().max(32)).min(1).max(4),
  })).max(6),
  gaps: z.array(z.string().trim().min(1).max(280)).max(5),
  founderAssessment: z.string().trim().min(1).max(600),
  opportunityContext: z.string().trim().min(1).max(600),
  recommendation: z.enum([...actions, "NEEDS_RESEARCH"]),
  reason: z.string().trim().min(1).max(750),
  reasonSourceIds: z.array(z.string().max(32)).max(6),
  nextStep: z.string().trim().min(1).max(400),
  identity: z.enum(["matched", "unclear"]),
  fields: z.array(z.object({
    field: z.enum(["jobTitle", "linkedInUrl", "github", "x", "websiteUrl"]),
    value: z.string().trim().min(1).max(400),
    sourceId: z.string().max(32),
  })).max(5),
});

const sourceSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["intro", "deck", "web", "crm", "scout"]),
  url: z.string().optional(),
  excerpt: z.string(),
});

const sourceIds = z.array(z.string().max(64)).max(6);
const sourced = <T extends z.ZodType>(value: T) => z.object({ value, sourceIds });
const name = sourced(z.string().trim().min(1).max(140));
const text = sourced(z.string().trim().min(1).max(400));
const url = sourced(httpUrl);

const personalDetailsSchema = z.object({
  name,
  identityMatch: z.enum(["matched", "unclear"]),
  jobTitle: text.optional(),
  founderRole: text.optional(),
  linkedInUrl: url.optional(),
  githubUrl: url.optional(),
  xUrl: url.optional(),
  websiteUrl: url.optional(),
  notes: z.array(text).max(6),
});

const companyDetailsSchema = z.object({
  name,
  websiteUrl: url.optional(),
  linkedInUrl: url.optional(),
  industry: text.optional(),
});

export const founderProfileInputSchema = z.object({
  personalDetails: personalDetailsSchema,
  companyDetails: companyDetailsSchema.nullable(),
  aiAssessment: z.object({
    summary: z.string().trim().min(1).max(1400),
    summarySourceIds: sourceIds.optional(),
    highlights: z.array(text).max(6),
    careerPeaks: z.array(text).max(2).optional(),
    lows: z.array(z.object({
      kind: z.enum(["risk", "evidence_gap"]),
      detail: z.string().trim().min(1).max(400),
      sourceIds,
    })).max(6),
    recommendation: z.object({
      action: z.enum([...actions, "NEEDS_RESEARCH"]),
      reason: z.string().trim().min(1).max(750),
      sourceIds,
      nextStep: z.string().trim().min(1).max(400),
    }),
  }),
});

export const founderProfileSchema = founderProfileInputSchema.extend({ sources: z.array(sourceSchema) });

export type FounderProfileInput = z.infer<typeof founderProfileInputSchema>;
export type FounderProfile = z.infer<typeof founderProfileSchema>;
export type Brief = z.infer<typeof briefSchema>;
export type FounderSubject = z.infer<typeof founderSubjectSchema>;
export type CompanyCandidate = z.infer<typeof companyCandidateSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type FounderRecord = {
  id: string;
  companyId: string | null;
  personalDetails: Omit<FounderProfile["personalDetails"], "identityMatch">;
  companyDetails: FounderProfile["companyDetails"];
  aiAssessment?: FounderProfile["aiAssessment"];
  sources?: Source[];
};
export type PreviewRecord = {
  id: string;
  name: string;
  operation: "Create" | "Update" | "Keep";
  fields: { label: string; value: string; sourceId?: string }[];
};
export type AssessmentView = {
  profile: FounderProfile;
  token: string | null;
  preview: { person: PreviewRecord; company: PreviewRecord | null } | null;
};
export type SaveResult = {
  id: string;
  companyId: string | null;
  personUrl: string;
  companyUrl: string | null;
  noteUrl: string;
};

export type RadarReviewProposal = {
  target: { id: string; name: string; create: boolean };
  token: string;
};
