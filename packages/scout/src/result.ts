import { personSchema, type Person } from '@boldcap/domain/person';
import { type Signal, type SignalWithPeople } from '@boldcap/domain/signal';
import { arxivPaperUrl, type ArxivCandidate } from '@boldcap/scout/arxiv-candidate';
import { conferencePaperUrl, type ConferencePaperCandidate } from '@boldcap/scout/conference-paper-candidate';
import { huggingFacePaperUrl, type HuggingFacePaperCandidate } from '@boldcap/scout/hugging-face-paper-candidate';

export function accountPerson(profileUrl: string, name: string, kind: 'github' | 'other', evidenceUrl: string): Person {
  return personSchema.parse({ name, links: [{ kind, url: profileUrl, evidenceUrls: [evidenceUrl] }] });
}

export function paperResult(paper: ArxivCandidate | HuggingFacePaperCandidate | ConferencePaperCandidate, observedAt: string): SignalWithPeople {
  let url: string;
  let occurredAt: string | undefined;
  let extra: Signal['extra'];
  if (paper.source === 'arxiv') {
    url = arxivPaperUrl(paper);
    const announced = 'announcedOn' in paper;
    occurredAt = announced ? paper.announcedOn : paper.submittedAt;
    extra = { paperId: paper.paperId, categories: paper.categories, [announced ? 'announcedOn' : 'submittedAt']: occurredAt };
  } else if (paper.source === 'hugging-face-papers') {
    url = huggingFacePaperUrl(paper);
    occurredAt = paper.featuredOn;
    extra = { paperId: paper.paperId, featuredOn: paper.featuredOn, upvotes: paper.upvotes };
  } else {
    url = conferencePaperUrl(paper);
    extra = 'paperUrl' in paper
      ? { paperId: paper.paperId, year: paper.year, paperUrl: paper.paperUrl }
      : { paperId: paper.paperId, year: paper.year, presentation: paper.presentation, ...(paper.forumId && { forumId: paper.forumId }) };
  }
  return {
    signal: { url, source: paper.source, title: paper.title, occurredAt, observedAt, extra },
    people: paper.authors.map((name) => personSchema.parse({ name })),
  };
}
