import { z } from 'zod';

const text = z.string().trim().min(1);
const url = z.httpUrl();
const year = z.number().int().min(1).max(9999);
const evidenceUrls = z.array(url).default([]);
const learnedAt = z.iso.datetime();
const personEvidenceSchema = z.object({ evidenceUrls, learnedAt });
export const huggingFaceAccountIdSchema = z.string().regex(/^[a-f0-9]{24}$/i);

export const personLinkSchema = z.object({
  kind: z.enum([
    'linkedin',
    'x',
    'github',
    'gitlab',
    'personal-website',
    'arxiv',
    'google-scholar',
    'orcid',
    'semantic-scholar',
    'dblp',
    'openreview',
    'hugging-face',
    'researchgate',
    'university-profile',
    'crunchbase',
    'other',
  ]),
  url,
  label: text.optional(),
  accountId: huggingFaceAccountIdSchema.optional(),
  evidenceUrls,
});

export const educationSchema = z.object({
  institution: text,
  degree: text.optional(),
  fieldOfStudy: text.optional(),
  startYear: year.optional(),
  endYear: year.optional(),
  status: z.enum(['completed', 'in-progress', 'not-completed', 'unknown']).default('unknown'),
  evidenceUrls,
  learnedAt: learnedAt.optional(),
});

export const companySchema = z.object({
  id: text,
  name: text,
  websiteUrl: url.optional(),
  linkedinUrl: url.optional(),
});

export const companyAffiliationSchema = z.object({
  companyId: companySchema.shape.id.optional(),
  organizationName: text.optional(),
  title: text.optional(),
  startYear: year.optional(),
  endYear: year.optional(),
  status: z.enum(['current', 'former', 'unknown']).default('unknown'),
  evidenceUrls,
  learnedAt: learnedAt.optional(),
}).refine(({ companyId, organizationName, title }) => !!(companyId || organizationName || title));

export const personStatusSchema = z.enum(['new', 'must_meet', 'meet', 'watch', 'pass']);
export const humanReviewStatusSchema = z.enum(['needs_review', 'seen']);
export type HumanReviewStatus = z.infer<typeof humanReviewStatusSchema>;
export const humanReviewFeedbackMaxLength = 1000;

export const personSchema = z.object({
  name: text,
  aliases: z.array(text).optional(),
  location: text.optional(),
  summary: text.optional(),
  summaryEvidence: personEvidenceSchema.optional(),
  identityEvidence: personEvidenceSchema.extend({ description: text }).optional(),
  notes: text.optional(),
  links: z.array(personLinkSchema).optional(),
  education: z.array(educationSchema).optional(),
  companyAffiliations: z.array(companyAffiliationSchema).optional(),
});

export const personRecordSchema = personSchema.extend({
  id: text,
  status: personStatusSchema.default('new'),
  aliases: personSchema.shape.aliases.default([]),
  links: personSchema.shape.links.default([]),
  education: personSchema.shape.education.default([]),
  companyAffiliations: personSchema.shape.companyAffiliations.default([]),
});

export type Person = z.infer<typeof personSchema>;
export type PersonRecord = z.infer<typeof personRecordSchema>;
export type PersonStatus = z.infer<typeof personStatusSchema>;
export type PersonLink = z.infer<typeof personLinkSchema>;
export type Education = z.infer<typeof educationSchema>;
export type Company = z.infer<typeof companySchema>;
export type CompanyAffiliation = z.infer<typeof companyAffiliationSchema>;
