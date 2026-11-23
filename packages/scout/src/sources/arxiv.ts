import { DOMParser, onWarningStopParsing, type Element } from '@xmldom/xmldom';
import {
  arxivCandidateSchema, arxivCategories, arxivLookbackDays, arxivResultLimit,
  type ArxivCandidate, type ArxivCategory,
} from '@boldcap/scout/arxiv-candidate';

const atom = 'http://www.w3.org/2005/Atom';
const freshnessWindow = arxivLookbackDays * 86_400_000;
const cacheDuration = 5 * 60_000;
const cache = new Map<string, { papers: ArxivCandidate[]; expiresAt: number }>();
const pending = new Map<string, Promise<ArxivCandidate[]>>();
let requestQueue = Promise.resolve();
let nextRequestAt = 0;

function atomText(element: Element, tag: string) {
  return element.getElementsByTagNameNS(atom, tag).item(0)?.textContent?.replace(/\s+/g, ' ').trim();
}

function readPapers(xml: string, categories: readonly ArxivCategory[]) {
  const document = new DOMParser({ onError: onWarningStopParsing }).parseFromString(xml, 'application/xml');
  const feed = document.documentElement;
  if (document.doctype || feed?.namespaceURI !== atom || feed.localName !== 'feed') {
    throw new Error('Could not read the arXiv feed.');
  }

  const entries = Array.from(feed.getElementsByTagNameNS(atom, 'entry'));
  const papers = new Map<string, ArxivCandidate>();
  for (const entry of entries) {
    const paperId = atomText(entry, 'id')?.match(/^https?:\/\/arxiv\.org\/abs\/(.+)$/)?.[1];
    const firstSubmission = Date.parse(atomText(entry, 'published') ?? '');
    const tags = Array.from(entry.getElementsByTagNameNS(atom, 'category'), (tag) => tag.getAttribute('term'));
    if (!categories.some((category) => tags.includes(category))) continue;
    const paper = arxivCandidateSchema.safeParse({
      source: 'arxiv',
      paperId,
      title: atomText(entry, 'title'),
      authors: Array.from(entry.getElementsByTagNameNS(atom, 'author'), (author) => atomText(author, 'name')),
      categories: arxivCategories.filter((category) => tags.includes(category)),
      submittedAt: Number.isFinite(firstSubmission) ? new Date(firstSubmission).toISOString() : undefined,
    });
    if (!paper.success) continue;
    const id = paper.data.paperId.replace(/v\d+$/, '');
    if (!papers.has(id)) papers.set(id, paper.data);
  }
  if (entries.length && !papers.size) throw new Error('Could not read the papers in the arXiv feed.');
  return [...papers.values()].sort((left, right) => right.submittedAt.localeCompare(left.submittedAt));
}

function loadPapers(categories: readonly ArxivCategory[]) {
  const key = categories.join(',');
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.papers);
  const existing = pending.get(key);
  if (existing) return existing;

  // Keep a single upstream request in flight and space requests across all category selections.
  const request = requestQueue.then(async () => {
    const wait = nextRequestAt - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    const query = new URLSearchParams({
      search_query: categories.map((category) => `cat:${category}`).join(' OR '),
      sortBy: 'submittedDate',
      sortOrder: 'descending',
      max_results: String(arxivResultLimit),
    });
    nextRequestAt = Date.now() + 3_000;
    const response = await fetch(`https://export.arxiv.org/api/query?${query}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`arXiv returned HTTP ${response.status}.`);
    }
    const papers = readPapers(await response.text(), categories);
    cache.set(key, { papers, expiresAt: Date.now() + cacheDuration });
    return papers;
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  requestQueue = request.then(() => undefined, () => undefined);
  return request;
}

export async function collectArxiv(categories: readonly ArxivCategory[] = arxivCategories) {
  const selected = arxivCategories.filter((category) => categories.includes(category));
  if (!selected.length) return [];
  const papers = await loadPapers(selected);
  const now = Date.now();
  return papers.filter(({ submittedAt }) => {
    const age = now - Date.parse(submittedAt);
    return age >= 0 && age <= freshnessWindow;
  });
}
