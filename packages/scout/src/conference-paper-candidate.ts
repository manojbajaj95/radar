import { z } from 'zod';

export const conferenceLabels = { icml: 'ICML', neurips: 'NeurIPS' } as const;
export const defaultConferenceYear = '2026';
export const conferenceYearSchema = z.string().regex(/^20\d{2}$/);
export const conferenceSourceSchema = z.enum(['icml', 'neurips']);
export type ConferenceSource = z.infer<typeof conferenceSourceSchema>;

export const openReviewForumIdSchema = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/);
const authorName = z.string().trim().min(1).max(300);
export const conferencePaperCandidateSchema = z.object({
  source: conferenceSourceSchema,
  year: conferenceYearSchema,
  paperId: z.string().regex(/^\d+$/),
  title: z.string().trim().min(1).max(1000),
  authors: z.array(authorName).min(1),
  presentation: z.enum(['poster', 'oral']),
  forumId: openReviewForumIdSchema.optional(),
  selectedAuthor: authorName.optional(),
}).refine(({ authors, selectedAuthor }) => !selectedAuthor || authors.includes(selectedAuthor));

export type ConferencePaperCandidate = z.infer<typeof conferencePaperCandidateSchema>;

export function conferenceLabel({ source, year }: { source: ConferenceSource; year: string }) {
  return `${conferenceLabels[source]} ${year}`;
}

export function conferenceCatalogUrl(source: ConferenceSource, year: string) {
  return `https://${source}.cc/virtual/${year}/papers.html`;
}

function conferencePaperPage({ source, year, presentation, paperId }: ConferencePaperCandidate) {
  return `https://${source}.cc/virtual/${year}/${presentation}/${paperId}`;
}

export function conferencePaperUrl(paper: ConferencePaperCandidate) {
  return paper.forumId ? `https://openreview.net/forum?id=${paper.forumId}` : conferencePaperPage(paper);
}
