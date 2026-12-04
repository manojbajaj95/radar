import { z } from 'zod';
import { parseFragment } from 'parse5';
import { attribute, elements, textContent } from './html.ts';
import { addPublicProfile, inBatches, publicResponse } from './public-metadata.ts';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { hackerNewsCandidateSchema, hackerNewsLinks, type HackerNewsCandidate } from '@boldcap/scout/hacker-news-candidate';
import { accountPerson } from '@boldcap/scout/result';

const hnSearch = 'https://hn.algolia.com/api/v1/search_by_date';
const daySeconds = 86_400;
const hitsSchema = z.object({ hits: z.array(z.unknown()), nbPages: z.number().int().nonnegative() });
const storySchema = z.object({
  objectID: z.string(),
  title: z.string(),
  author: z.string(),
  created_at: z.iso.datetime(),
  url: z.string().nullish(),
  story_text: z.string().nullish(),
  points: z.number().int().nonnegative(),
  num_comments: z.number().int().nonnegative(),
});

type StoryKind = HackerNewsCandidate['kind'];
const storySignalSchema = hackerNewsCandidateSchema.partial({ projectUrl: true });
type StorySignal = z.infer<typeof storySignalSchema>;

function dedupeUrl(value: string) {
  const url = new URL(value);
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^(?:ref|fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  const host = url.host.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  return `${host}${host === 'github.com' ? path.toLowerCase() : path}${url.search}`;
}

async function collect(kind: StoryKind, now: number, daily: boolean, signal?: AbortSignal): Promise<StorySignal[]> {
  const show = kind === 'Show HN';
  const cutoff = now - daySeconds * (show || daily ? 1 : 7);
  const query = new URLSearchParams({
    tags: show ? 'show_hn' : 'story',
    numericFilters: `created_at_i>${cutoff},created_at_i<=${now}`,
    hitsPerPage: daily ? '100' : '250',
  });
  if (!show) query.set('query', 'Launch HN');

  const candidates: StorySignal[] = [];
  let pages = 1;
  for (let page = 0; page < pages; page++) {
    query.set('page', String(page));
    const timeout = AbortSignal.timeout(10_000);
    const response = await fetch(`${hnSearch}?${query}`, {
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) throw new Error(`Hacker News Search returned HTTP ${response.status}.`);
    const { hits, nbPages } = hitsSchema.parse(await response.json());
    if (page === 0 && daily) pages = nbPages;
    for (const hit of hits) {
      const story = storySchema.safeParse(hit);
      if (!story.success) continue;
      const { objectID, author, title, created_at, url, story_text, points, num_comments } = story.data;
      const matchesTitle = daily && show ? /^show hn\b/i.test(title.trim()) : title.trim().toLowerCase().startsWith(`${kind.toLowerCase()}:`);
      if (!matchesTitle) continue;
      const bodyLinks = Array.from((story_text ?? '').matchAll(/<a\b[^>]*\bhref\s*=\s*(["'])([^"'<>]+)\1/gi),
        ([, , link]) => link.replaceAll(/&#(?:x2f|47);/gi, '/').replaceAll('&amp;', '&'));
      const projectUrl = [url, ...bodyLinks].find((link) => hackerNewsCandidateSchema.shape.projectUrl.safeParse(link).success) ?? undefined;
      if (!projectUrl && !daily) continue;
      const candidate = storySignalSchema.safeParse({
        source: 'hacker-news', kind, storyId: objectID, author, title, projectUrl, postedAt: created_at, points, comments: num_comments,
      });
      if (candidate.success) candidates.push(candidate.data);
    }
  }
  return candidates.sort((left, right) => right.points - left.points || right.comments - left.comments || right.postedAt.localeCompare(left.postedAt));
}

function storyResult(story: StorySignal, observedAt: string): SignalWithPeople {
  const { threadUrl, profileUrl } = hackerNewsLinks(story);
  const { source, title, author, postedAt, storyId, kind, points, comments, projectUrl } = story;
  return {
    signal: { url: threadUrl, source, title, occurredAt: postedAt, observedAt,
      extra: { storyId, kind, points, comments, ...(projectUrl && { projectUrl }) } },
    people: [accountPerson(profileUrl, author, 'other', threadUrl)],
  };
}

async function addSubmitterProfiles(results: SignalWithPeople[], signal?: AbortSignal) {
  const byAuthor = new Map<string, SignalWithPeople['people']>();
  for (const { people } of results) {
    const [person] = people;
    const observations = byAuthor.get(person.name) ?? [];
    if (!observations.length) byAuthor.set(person.name, observations);
    observations.push(person);
  }
  await inBatches([...byAuthor], 12, async ([author, observations]) => {
    const record = `https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(author)}.json`;
    const response = await publicResponse(record, signal);
    const user = z.object({ id: z.string(), about: z.string().optional() }).safeParse(await response?.json().catch(() => undefined));
    if (!user.success || user.data.id !== author || !user.data.about) return;
    const about = parseFragment(user.data.about);
    const links = new Set<string>();
    for (const element of elements(about)) {
      if (element.tagName !== 'a') continue;
      const href = attribute(element, 'href');
      if (href) links.add(href);
    }
    const fields = textContent(about).matchAll(/(?:^|\s)(?:GitHub|LinkedIn|ORCID|Twitter|Hugging Face):\s*(https?:\/\/[^\s<>"']+)/gi);
    for (const [, href] of fields) links.add(href.replace(/[.,;]$/, ''));
    for (const person of observations) {
      const profile = person.links?.[0]?.url;
      if (profile) for (const href of links) addPublicProfile(person, href, profile);
    }
  });
  return results;
}

export async function collectDailyHackerNews(): Promise<SignalWithPeople[]> {
  const now = Math.floor(Date.now() / 1000);
  const [launches, showcases] = await Promise.all([collect('Launch HN', now, true), collect('Show HN', now, true)]);
  const unique = new Map([...launches, ...showcases].map((story) => [story.storyId, story]));
  const observedAt = new Date().toISOString();
  const results = [...unique.values()].sort((left, right) => right.postedAt.localeCompare(left.postedAt))
    .map((story) => storyResult(story, observedAt));
  return addSubmitterProfiles(results);
}

export async function collectHackerNews(signal?: AbortSignal): Promise<SignalWithPeople[]> {
  const now = Math.floor(Date.now() / 1000);
  const [launches, showcases] = await Promise.all([collect('Launch HN', now, false, signal), collect('Show HN', now, false, signal)]);
  const unique = new Map<string, HackerNewsCandidate>();
  for (const candidate of [...launches.slice(0, 2), ...showcases, ...launches.slice(2)]) {
    if (!candidate.projectUrl) continue;
    const key = dedupeUrl(candidate.projectUrl);
    if (!unique.has(key)) unique.set(key, { ...candidate, projectUrl: candidate.projectUrl });
    if (unique.size === 5) break;
  }
  const observedAt = new Date().toISOString();
  return addSubmitterProfiles([...unique.values()].map((story) => storyResult(story, observedAt)), signal);
}
