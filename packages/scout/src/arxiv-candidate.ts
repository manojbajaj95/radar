import { z } from 'zod';

export const arxivUrl = 'https://arxiv.org';
export const arxivLookbackDays = 7;
export const arxivResultLimit = 20;
export const arxivCategories = ['cs.LG', 'cs.AI'] as const;
export const arxivCategorySchema = z.enum(arxivCategories);
export type ArxivCategory = z.infer<typeof arxivCategorySchema>;
export const arxivCategoryLabels = {
  'cs.LG': 'Machine Learning',
  'cs.AI': 'Artificial Intelligence',
} satisfies Record<ArxivCategory, string>;

const authorName = z.string().trim().min(1).max(300);
export const arxivPaperIdSchema = z.string().regex(/^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v[1-9]\d*)?$/);
export const arxivCandidateSchema = z.object({
  source: z.literal('arxiv'),
  paperId: arxivPaperIdSchema,
  title: z.string().trim().min(1).max(1000),
  authors: z.array(authorName).min(1),
  categories: z.array(arxivCategorySchema).min(1),
  submittedAt: z.iso.datetime(),
  selectedAuthor: authorName.optional(),
}).refine(({ authors, selectedAuthor }) => !selectedAuthor || authors.includes(selectedAuthor));

export type ArxivCandidate = z.infer<typeof arxivCandidateSchema>;

export function arxivPaperUrl({ paperId }: ArxivCandidate) {
  return `${arxivUrl}/abs/${paperId}`;
}
