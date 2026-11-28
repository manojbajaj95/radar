import { z } from 'zod';

export const conferenceLabels = {
  icml: 'ICML', neurips: 'NeurIPS', iclr: 'ICLR', colm: 'COLM', cvpr: 'CVPR', iccv: 'ICCV',
  acl: 'ACL', emnlp: 'EMNLP', naacl: 'NAACL', mlsys: 'MLSys', osdi: 'USENIX OSDI',
} as const;
export const defaultConferenceYear = '2026';
export function normalizeAuthorName(name: string) {
  return name.normalize('NFC').replace(/\s+/gu, ' ').trim();
}

export const conferenceYearSchema = z.string().regex(/^20\d{2}$/);
export const conferenceSourceSchema = z.enum(Object.keys(conferenceLabels) as (keyof typeof conferenceLabels)[]);
export type ConferenceSource = z.infer<typeof conferenceSourceSchema>;
export const virtualConferenceSourceSchema = z.enum(['icml', 'neurips', 'iclr']);
const proceedingsSourceSchema = conferenceSourceSchema.exclude(virtualConferenceSourceSchema.options);
export type ProceedingsSource = z.infer<typeof proceedingsSourceSchema>;

export function conferenceDefaultYear(source: ConferenceSource) {
  return source === 'iccv' || source === 'naacl' ? '2025' : defaultConferenceYear;
}

export const openReviewForumIdSchema = z.string().regex(/^[A-Za-z0-9_-]{6,64}$/);
const authorName = z.string().trim().min(1).max(300);
const paper = z.object({
  year: conferenceYearSchema,
  title: z.string().trim().min(1).max(1000),
  authors: z.array(authorName).min(1),
  selectedAuthor: authorName.optional(),
});
export const proceedingsPaperSchema = paper.extend({
  source: proceedingsSourceSchema,
  paperId: z.string().min(1).max(1000),
  paperUrl: z.httpUrl(),
});
export const conferencePaperCandidateSchema = z.union([
  paper.extend({
    source: virtualConferenceSourceSchema,
    paperId: z.string().regex(/^\d+$/),
    presentation: z.enum(['poster', 'oral', 'spotlight']),
    forumId: openReviewForumIdSchema.optional(),
  }),
  proceedingsPaperSchema,
]).refine(({ authors, selectedAuthor }) => !selectedAuthor || authors.includes(selectedAuthor));

export type ConferencePaperCandidate = z.infer<typeof conferencePaperCandidateSchema>;

export function conferenceLabel({ source, year }: { source: ConferenceSource; year: string }) {
  return `${conferenceLabels[source]} ${year}`;
}

export function conferenceCatalogUrl(source: ConferenceSource, year: string) {
  switch (source) {
    case 'icml':
    case 'neurips':
    case 'iclr':
      return `https://${source}.cc/virtual/${year}/papers.html`;
    case 'colm':
      return year < '2026'
        ? `https://colmweb.org/${year}/AcceptedPapers`
        : `https://colm.cc/Conferences/${year}/AcceptedPapers`;
    case 'cvpr':
    case 'iccv':
      return `https://openaccess.thecvf.com/${source.toUpperCase()}${year}?day=all`;
    case 'acl':
    case 'emnlp':
    case 'naacl':
      return `https://aclanthology.org/events/${source}-${year}/`;
    case 'mlsys':
      return `https://proceedings.mlsys.org/paper_files/paper/${year}`;
    case 'osdi':
      return `https://www.usenix.org/conference/osdi${year.slice(2)}/technical-sessions`;
  }
}

export function conferencePaperUrl(paper: ConferencePaperCandidate) {
  if ('paperUrl' in paper) return paper.paperUrl;
  if (paper.forumId) return `https://openreview.net/forum?id=${paper.forumId}`;
  const { source, year, presentation, paperId } = paper;
  return `https://${source}.cc/virtual/${year}/${presentation}/${paperId}`;
}
