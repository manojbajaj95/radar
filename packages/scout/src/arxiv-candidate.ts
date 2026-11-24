import { z } from 'zod';

export const arxivUrl = 'https://arxiv.org';
export const arxivNewListingsUrl = `${arxivUrl}/list/cs/new`;
export const arxivResultLimit = 20;
export const arxivCategories = ['cs.LG', 'cs.AI', 'cs.CL', 'cs.CV', 'cs.RO', 'cs.DC', 'cs.CR', 'cs.SE'] as const;
export const arxivCategorySchema = z.enum(arxivCategories);
export type ArxivCategory = z.infer<typeof arxivCategorySchema>;
export const arxivCategoryLabels = {
  'cs.LG': 'Machine Learning',
  'cs.AI': 'Artificial Intelligence',
  'cs.CL': 'Computation and Language',
  'cs.CV': 'Computer Vision',
  'cs.RO': 'Robotics',
  'cs.DC': 'Distributed Computing',
  'cs.CR': 'Cryptography and Security',
  'cs.SE': 'Software Engineering',
} satisfies Record<ArxivCategory, string>;

const authorName = z.string().trim().min(1).max(300);
export const arxivPaperIdSchema = z.string().regex(/^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v[1-9]\d*)?$/);
const arxivPaperSchema = z.object({
  source: z.literal('arxiv'),
  paperId: arxivPaperIdSchema,
  title: z.string().trim().min(1).max(1000),
  authors: z.array(authorName).min(1),
  categories: z.array(arxivCategorySchema).min(1),
  selectedAuthor: authorName.optional(),
});
export const arxivCandidateSchema = z.union([
  arxivPaperSchema.extend({ announcedOn: z.iso.date() }),
  arxivPaperSchema.extend({ submittedAt: z.iso.datetime() }),
]).refine(({ authors, selectedAuthor }) => !selectedAuthor || authors.includes(selectedAuthor));

export type ArxivCandidate = z.infer<typeof arxivCandidateSchema>;

export function arxivPaperUrl({ paperId }: ArxivCandidate) {
  return `${arxivUrl}/abs/${paperId}`;
}
