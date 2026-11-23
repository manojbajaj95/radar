import { z } from 'zod';
import { arxivPaperIdSchema } from '@boldcap/scout/arxiv-candidate';

export const huggingFacePapersUrl = 'https://huggingface.co/papers';
export const huggingFacePaperDateSchema = z.iso.date();

export function huggingFaceToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

const authorName = z.string().trim().min(1).max(300);
export const huggingFacePaperCandidateSchema = z.object({
  source: z.literal('hugging-face-papers'),
  paperId: arxivPaperIdSchema,
  title: z.string().trim().min(1).max(1000),
  authors: z.array(authorName),
  featuredOn: huggingFacePaperDateSchema,
  upvotes: z.number().int().nonnegative(),
  selectedAuthor: authorName.optional(),
}).refine(({ authors, selectedAuthor }) => !selectedAuthor || authors.includes(selectedAuthor));

export type HuggingFacePaperCandidate = z.infer<typeof huggingFacePaperCandidateSchema>;

export function huggingFacePaperUrl({ paperId }: HuggingFacePaperCandidate) {
  return `${huggingFacePapersUrl}/${paperId}`;
}
