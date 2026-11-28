import { z } from 'zod';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { arxivCandidateSchema, type ArxivCandidate } from '@boldcap/scout/arxiv-candidate';
import { conferenceLabel, conferencePaperCandidateSchema, conferenceSourceSchema, type ConferencePaperCandidate } from '@boldcap/scout/conference-paper-candidate';
import { githubTrendingCandidateSchema, githubTrendingSignal } from '@boldcap/scout/github-trending-candidate';
import { hackerNewsCandidateSchema, type HackerNewsCandidate } from '@boldcap/scout/hacker-news-candidate';
import { huggingFacePaperCandidateSchema, type HuggingFacePaperCandidate } from '@boldcap/scout/hugging-face-paper-candidate';
import { trendshiftCandidateSchema, type TrendshiftCandidate } from '@boldcap/scout/trendshift-candidate';

export { githubOrigin, trendingUrl, trendingArchiveUrl } from '@boldcap/scout/github-trending-candidate';
export {
  conferenceCatalogUrl, conferenceDefaultYear, conferenceLabel, conferenceLabels, conferencePaperUrl,
  conferenceSourceSchema, conferenceYearSchema, defaultConferenceYear, type ConferencePaperCandidate,
} from '@boldcap/scout/conference-paper-candidate';
export { hackerNewsLinks, hackerNewsUrl } from '@boldcap/scout/hacker-news-candidate';
export { huggingFacePaperDateSchema, huggingFacePaperUrl, huggingFacePapersUrl, huggingFaceToday, type HuggingFacePaperCandidate } from '@boldcap/scout/hugging-face-paper-candidate';
export { trendshiftRepositoryUrl, trendshiftTopicsUrl, trendshiftTopicUrl } from '@boldcap/scout/trendshift-candidate';
export { arxivCategories, arxivCategoryLabels, arxivCategorySchema, arxivNewListingsUrl, arxivPaperUrl, arxivResultLimit, arxivUrl, type ArxivCandidate, type ArxivCategory } from '@boldcap/scout/arxiv-candidate';
export { signalWithPeopleSchema, type SignalWithPeople } from '@boldcap/domain/signal';

export const scoutCandidateSchema = z.union([
  arxivCandidateSchema, huggingFacePaperCandidateSchema, conferencePaperCandidateSchema, hackerNewsCandidateSchema,
  trendshiftCandidateSchema, githubTrendingCandidateSchema,
]);
export type ScoutCandidate = z.infer<typeof scoutCandidateSchema>;

/** Adapt a discovery result to the existing profile review payload. */
export function reviewCandidate({ signal, people }: SignalWithPeople, personIndex?: number): ScoutCandidate | undefined {
  const person = people[personIndex ?? 0];
  if (personIndex !== undefined && !person) return undefined;

  const parsed = scoutCandidateSchema.safeParse({
    ...signal.extra,
    source: signal.source,
    title: signal.title,
    observedAt: signal.observedAt,
    postedAt: signal.occurredAt,
    authors: people.map(({ name }) => name),
    selectedAuthor: personIndex === undefined ? undefined : person?.name,
    author: person?.name,
    login: person?.links?.find(({ kind }) => kind === 'github')?.url.split('/').at(-1),
  });
  return parsed.success ? parsed.data : undefined;
}

export function isArxiv(candidate: ScoutCandidate): candidate is ArxivCandidate {
  return 'source' in candidate && candidate.source === 'arxiv';
}

export function isConferencePaper(candidate: ScoutCandidate): candidate is ConferencePaperCandidate {
  return 'source' in candidate && conferenceSourceSchema.safeParse(candidate.source).success;
}

export function isHackerNews(candidate: ScoutCandidate): candidate is HackerNewsCandidate {
  return 'source' in candidate && candidate.source === 'hacker-news';
}

export function isHuggingFacePaper(candidate: ScoutCandidate): candidate is HuggingFacePaperCandidate {
  return 'source' in candidate && candidate.source === 'hugging-face-papers';
}

export function isTrendshift(candidate: ScoutCandidate): candidate is TrendshiftCandidate {
  return 'source' in candidate && candidate.source === 'trendshift';
}

export function scoutSignal(candidate: ScoutCandidate) {
  if (isArxiv(candidate)) {
    const { selectedAuthor, title } = candidate;
    const paper = 'announcedOn' in candidate
      ? `arXiv announced “${title}” in its ${candidate.announcedOn} edition.`
      : `“${title}” was first submitted to arXiv on ${candidate.submittedAt.slice(0, 10)} UTC.`;
    return selectedAuthor ? `arXiv lists ${selectedAuthor} as an author. ${paper}` : paper;
  }
  if (isHuggingFacePaper(candidate)) {
    const { selectedAuthor, title, featuredOn } = candidate;
    const paper = `Hugging Face Daily Papers featured “${title}” on ${featuredOn}.`;
    return selectedAuthor ? `${paper} Its author list includes ${selectedAuthor}.` : paper;
  }
  if (isConferencePaper(candidate)) {
    const paper = `${conferenceLabel(candidate)} accepted “${candidate.title}”.`;
    return candidate.selectedAuthor ? `${paper} The public author list includes ${candidate.selectedAuthor}.` : paper;
  }
  if (isHackerNews(candidate)) {
    const { title, author, postedAt } = candidate;
    return `@${author} submitted “${title}” on ${postedAt.slice(0, 10)} UTC.`;
  }
  if (isTrendshift(candidate)) {
    return `Trendshift listed ${candidate.repository} under “${candidate.topic}” when checked on ${candidate.observedAt.slice(0, 10)} UTC.`;
  }
  return githubTrendingSignal(candidate);
}
