import { defaultTreeAdapter as tree, parse } from 'parse5';
import { conferenceCatalogUrl, conferenceLabel, openReviewForumIdSchema, proceedingsPaperSchema, type ProceedingsSource } from '@boldcap/scout/conference-paper-candidate';
import { paperResult } from '@boldcap/scout/result';
import { attribute, elements, findElement, hasClass, textContent, type ParentNode } from './html.ts';

type Paper = { url: string; id: string; title: string; authors: string[] };

function links(parent: ParentNode) {
  return [...elements(parent)].filter((element) => element.tagName === 'a');
}

function readColm(document: ParentNode): Paper[] {
  const papers: Paper[] = [];
  for (const link of links(document)) {
    const url = attribute(link, 'href') ?? '';
    const forumId = url.match(/^https:\/\/openreview\.net\/forum\?id=([A-Za-z0-9_-]+)$/)?.[1];
    const parent = link.parentNode;
    if (!forumId || !parent || !tree.isElementNode(parent) || parent.tagName !== 'p') continue;
    const authors = findElement(parent, (element) => element.tagName === 'em');
    if (!authors) throw new Error('Could not read a COLM author list.');
    papers.push({ url, id: openReviewForumIdSchema.parse(forumId), title: textContent(link), authors: textContent(authors).split(',') });
  }
  return papers;
}

function readCvf(document: ParentNode, catalogUrl: string, source: 'cvpr' | 'iccv', year: string): Paper[] {
  const papers: Paper[] = [];
  const pathPrefix = `/content/${source.toUpperCase()}${year}/html/`;
  for (const row of elements(document)) {
    if (row.tagName !== 'dt' || !hasClass(row, 'ptitle')) continue;
    const title = findElement(row, (element) => element.tagName === 'a');
    const href = title && attribute(title, 'href');
    if (!title || !href) throw new Error('Could not read a CVF paper link.');
    const url = new URL(href, catalogUrl);
    const id = url.pathname.split('/').at(-1)?.replace(/\.html$/, '');
    // CVF used paths such as /content_cvpr_2018/html/ before introducing the current layout.
    const legacyPrefix = `/content_${source}_${year}/html/`;
    if (url.origin !== new URL(catalogUrl).origin || !id ||
        (!url.pathname.startsWith(pathPrefix) && !url.pathname.startsWith(legacyPrefix))) {
      throw new Error('Could not verify a CVF paper belongs to this edition.');
    }
    const siblings = row.parentNode?.childNodes ?? [];
    let next = siblings.indexOf(row) + 1;
    while (next < siblings.length && !tree.isElementNode(siblings[next])) next++;
    const detail = siblings[next];
    if (!detail || !tree.isElementNode(detail) || detail.tagName !== 'dd') throw new Error('Could not read a CVF author list.');
    const authors = [...elements(detail)]
      .filter((element) => element.tagName === 'input' && attribute(element, 'name') === 'query_author')
      .map((element) => attribute(element, 'value') ?? '');
    papers.push({ url: url.href, id, title: textContent(title), authors });
  }
  return papers;
}

function readAnthology(document: ParentNode, catalogUrl: string, source: 'acl' | 'emnlp' | 'naacl', year: string): Paper[] {
  const paperPath = new RegExp(`^/(${year}\\.${source}-(?:long|short|main)\\.[1-9]\\d*)/$`);
  const papers: Paper[] = [];
  for (const link of links(document)) {
    const href = attribute(link, 'href') ?? '';
    const id = paperPath.exec(href)?.[1];
    const title = link.parentNode;
    if (!id || !title || !tree.isElementNode(title) || title.tagName !== 'strong' || !title.parentNode) continue;
    const authors = links(title.parentNode)
      .filter((author) => attribute(author, 'href')?.startsWith('/people/'))
      .map(textContent);
    papers.push({ url: new URL(href, catalogUrl).href, id, title: textContent(link), authors });
  }
  return papers;
}

function readMlsys(document: ParentNode, catalogUrl: string, year: string): Paper[] {
  const papers: Paper[] = [];
  const paperPath = new RegExp(`^/paper_files/paper/${year}/hash/([a-f0-9]+)-Abstract(?:-Conference)?\\.html$`);
  for (const link of links(document)) {
    if (attribute(link, 'title') !== 'paper title' || !link.parentNode) continue;
    const href = attribute(link, 'href') ?? '';
    const id = paperPath.exec(href)?.[1];
    if (!id) continue;
    const authors = findElement(link.parentNode, (element) => Boolean(hasClass(element, 'paper-authors')));
    papers.push({ url: new URL(href, catalogUrl).href, id, title: textContent(link), authors: authors ? textContent(authors).split(',') : [] });
  }
  return papers;
}

async function fetchDocument(url: string, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(50_000);
  const response = await fetch(url, { cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 404) return null;
    throw new Error(`Proceedings returned HTTP ${response.status} for ${url}.`);
  }
  return parse(await response.text());
}

async function readOsdi(document: ParentNode, catalogUrl: string, year: string, signal?: AbortSignal) {
  const paperPath = new RegExp(`^/conference/osdi${year.slice(2)}/presentation/([a-z0-9-]+)$`);
  const paperUrls = new Map<string, string>();
  for (const entry of elements(document)) {
    if (entry.tagName !== 'article' || !hasClass(entry, 'node-paper')) continue;
    const heading = findElement(entry, (element) => element.tagName === 'h2');
    const link = heading && findElement(heading, (element) => element.tagName === 'a');
    const href = link && attribute(link, 'href');
    const id = href && paperPath.exec(href)?.[1];
    if (href && id) paperUrls.set(id, new URL(href, catalogUrl).href);
  }

  // Use the individual papers' citation metadata. The program interleaves author names with affiliations.
  const papers: Paper[] = [];
  const entries = [...paperUrls];
  for (let offset = 0; offset < entries.length; offset += 6) {
    const batch = await Promise.all(entries.slice(offset, offset + 6).map(async ([id, url]) => {
      const page = await fetchDocument(url, signal);
      if (!page) throw new Error(`Could not find the OSDI paper at ${url}.`);
      const meta = [...elements(page)].filter((element) => element.tagName === 'meta');
      const citation = (name: string) => meta.filter((element) => attribute(element, 'name') === name)
        .map((element) => attribute(element, 'content') ?? '');
      const [title] = citation('citation_title');
      if (!title) throw new Error(`Could not read OSDI citation metadata at ${url}.`);
      return { url, id, title, authors: citation('citation_author') };
    }));
    papers.push(...batch);
  }
  return papers;
}

export async function collectProceedings(source: ProceedingsSource, year: string, signal?: AbortSignal) {
  const catalogUrl = conferenceCatalogUrl(source, year);
  const document = await fetchDocument(catalogUrl, signal);
  if (!document) return [];
  let papers: Paper[];
  switch (source) {
    case 'colm':
      papers = readColm(document);
      break;
    case 'cvpr':
    case 'iccv':
      papers = readCvf(document, catalogUrl, source, year);
      break;
    case 'acl':
    case 'emnlp':
    case 'naacl':
      papers = readAnthology(document, catalogUrl, source, year);
      break;
    case 'mlsys':
      papers = readMlsys(document, catalogUrl, year);
      break;
    case 'osdi':
      papers = await readOsdi(document, catalogUrl, year, signal);
      break;
  }
  if (!papers.length) throw new Error(`Could not read main-track papers for ${conferenceLabel({ source, year })}.`);
  const observedAt = new Date().toISOString();
  const results = new Map(papers.map(({ url, id, title, authors }) => {
    const paper = proceedingsPaperSchema.parse({
      source, year, paperId: id, paperUrl: url, title, authors: authors.map((name) => name.trim()).filter(Boolean),
    });
    return [url, paperResult(paper, observedAt)];
  }));
  return [...results.values()];
}
