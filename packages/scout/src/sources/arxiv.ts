import { defaultTreeAdapter as tree, parse, type DefaultTreeAdapterTypes } from 'parse5';
import {
  arxivCandidateSchema, arxivCategories, arxivNewListingsUrl, arxivResultLimit,
  type ArxivCandidate, type ArxivCategory,
} from '@boldcap/scout/arxiv-candidate';
import { paperResult } from '@boldcap/scout/result';

type Element = DefaultTreeAdapterTypes.Element;
type ParentNode = DefaultTreeAdapterTypes.ParentNode;
type Edition = { editionDate: string; candidates: ArxivCandidate[] };
type ObservedEdition = Edition & { observedAt: string };

const cacheDuration = 5 * 60_000;
let cached: { edition: ObservedEdition; expiresAt: number } | undefined;
let pending: Promise<ObservedEdition> | undefined;

function* elements(parent: ParentNode): Generator<Element> {
  for (const child of parent.childNodes) {
    if (!tree.isElementNode(child)) continue;
    yield child;
    yield* elements(child);
  }
}

function findElement(parent: ParentNode, matches: (element: Element) => boolean) {
  for (const element of elements(parent)) {
    if (matches(element)) return element;
  }
}

function attribute(element: Element, name: string) {
  return element.attrs.find((attr) => attr.name === name)?.value;
}

function hasClass(element: Element, name: string) {
  return attribute(element, 'class')?.split(/\s+/).includes(name);
}

function textContent(parent: ParentNode): string {
  return parent.childNodes.map((child) => {
    if (tree.isTextNode(child)) return child.value;
    return tree.isElementNode(child) ? textContent(child) : '';
  }).join('').replace(/\s+/g, ' ');
}

function readEdition(html: string): Edition {
  const content = findElement(parse(html), (element) => attribute(element, 'id') === 'content-inner');
  if (!content) throw new Error('Could not read the arXiv daily listings.');

  const headings = [...elements(content)].filter((element) => element.tagName === 'h3');
  const dateLabel = headings.map(textContent).find((label) => label.startsWith('Showing new listings for '));
  const date = dateLabel?.match(/, (\d{1,2} [A-Za-z]+ \d{4})$/)?.[1];
  const publishedAt = date ? Date.parse(`${date} UTC`) : NaN;
  if (!Number.isFinite(publishedAt)) throw new Error('Could not read the arXiv edition date.');
  const editionDate = new Date(publishedAt).toISOString().slice(0, 10);

  // The first section contains first announcements. Cross-lists and replacements have their own sections.
  const newHeading = headings.find((heading) => textContent(heading).startsWith('New submissions'));
  const count = newHeading && textContent(newHeading).match(/\(showing (\d+) of (\d+) entries\)/);
  const list = newHeading?.parentNode;
  if (!list || !tree.isElementNode(list) || list.tagName !== 'dl' || !count || count[1] !== count[2]) {
    throw new Error('Could not read the complete new-submissions section for this arXiv edition.');
  }

  const rows = list.childNodes.filter(tree.isElementNode);
  const identifiers = rows.filter((element) => element.tagName === 'dt');
  const details = rows.filter((element) => element.tagName === 'dd');
  if (identifiers.length !== Number(count[2]) || details.length !== identifiers.length) {
    throw new Error('Could not read all papers in this arXiv edition.');
  }

  const papers = new Map<string, ArxivCandidate>();
  for (const [index, detail] of details.entries()) {
    const fields = [...elements(detail)];
    const subjects = fields.find((element) => hasClass(element, 'list-subjects'));
    if (!subjects) throw new Error('Could not read the subjects for an arXiv paper.');
    const tags = new Set([...textContent(subjects).matchAll(/\(([\w.-]+)\)/g)].map((match) => match[1]));
    const categories = arxivCategories.filter((category) => tags.has(category));
    if (!categories.length) continue;

    const link = findElement(identifiers[index], (element) => attribute(element, 'title') === 'Abstract');
    const paperId = link && attribute(link, 'href')?.match(/^\/abs\/(.+?)(?:v\d+)?$/)?.[1];
    const title = fields.find((element) => hasClass(element, 'list-title'));
    const authorList = fields.find((element) => hasClass(element, 'list-authors'));
    const authors = authorList ? [...elements(authorList)].filter((element) => element.tagName === 'a').map(textContent) : [];
    const paper = arxivCandidateSchema.parse({
      source: 'arxiv', paperId, title: title && textContent(title).replace(/^Title:\s*/, ''), authors,
      categories, announcedOn: editionDate,
    });
    if (!papers.has(paper.paperId)) papers.set(paper.paperId, paper);
  }

  return { editionDate, candidates: [...papers.values()] };
}

function loadEdition(): Promise<ObservedEdition> {
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.edition);
  if (pending) return pending;

  pending = (async () => {
    const response = await fetch(`${arxivNewListingsUrl}?show=2000`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`arXiv returned HTTP ${response.status}.`);
    }
    const edition = { ...readEdition(await response.text()), observedAt: new Date().toISOString() };
    cached = { edition, expiresAt: Date.now() + cacheDuration };
    return edition;
  })().finally(() => { pending = undefined; });
  return pending;
}

export async function collectArxiv(categories: readonly ArxivCategory[] = arxivCategories, limit = arxivResultLimit) {
  const { editionDate, candidates, observedAt } = await loadEdition();
  return {
    editionDate,
    results: candidates.filter((paper) => paper.categories.some((category) => categories.includes(category)))
      .slice(0, limit).map((paper) => paperResult(paper, observedAt)),
  };
}
