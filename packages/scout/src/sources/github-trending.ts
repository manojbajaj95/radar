import { z } from 'zod';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { githubOrigin, githubTrendingCandidateSchema, trendingArchiveUrl, trendingUrl } from '@boldcap/scout/github-trending-candidate';
import { githubHeaders } from './github-people.ts';
import { accountPerson } from '@boldcap/scout/result';
import { addProfile, addPublicProfile } from './public-metadata.ts';

const archiveApi = 'https://gitstock.org/api/v1/github/trending';
const githubApi = 'https://api.github.com';
const coverageSchema = z.object({ periods: z.array(z.object({ period: z.string(), earliest_date: z.string() })) });
const snapshotSchema = z.object({ date: z.iso.date(), items: z.array(z.object({ owner: z.string(), repo: z.string() })) });
const repositorySchema = z.object({ full_name: z.string(), created_at: z.iso.datetime() });
const userSchema = z.object({ type: z.string(), name: z.string().nullable(), bio: z.string().nullable(), blog: z.string().nullish(), twitter_username: z.string().nullish() });
const automationLogins = /(?:^|-)bot$|^(?:dependabot|github-actions|copilot|cursoragent)$/i;
const automationName = /\b(?:cursor agent|github copilot|(?:coding|ai) agent|bot)\b/i;
const automationBio = /^(?:(?:i am|i'm|this is)\s+)?(?:(?:a|an|the)\s+)?(?:ai coding agent|bot account|automated account|service account)\b/i;

type TrendingRepository = { repository: string; starsToday: number; developers: string[] };

function previousDay(day: string) {
  return new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
}

function trendingRepositories(html: string, observedAt: string): TrendingRepository[] {
  const repositories: TrendingRepository[] = [];
  // GitHub publishes Trending as HTML. Read repository headings and linked contributor avatars.
  const articles = html.matchAll(/<article\b[^>]*\bclass="[^"]*\bBox-row\b[^"]*"[^>]*>([\s\S]*?)<\/article>/gi);
  for (const [, article] of articles) {
    const repository = article.match(/<h2\b[^>]*>\s*<a\b[^>]*\bhref="\/([^"?#]+)"/i)?.[1];
    const stars = article.match(/([\d,]+) stars? today\b/i)?.[1];
    if (!repository || !stars) continue;

    const owner = repository.split('/')[0].toLowerCase();
    const developers = Array.from(article.matchAll(/<a\b[^>]*\bdata-hovercard-type="user"[^>]*\bhref="\/([a-z\d-]+)"/gi), ([, login]) => login);
    const starsToday = Number(stars.replaceAll(',', ''));
    const validDevelopers = [...new Set(developers.map((login) => login.toLowerCase()))].filter((login) => !automationLogins.test(login) &&
      githubTrendingCandidateSchema.safeParse({ login, repository, starsToday, observedAt }).success);
    validDevelopers.sort((left, right) => Number(right.toLowerCase() === owner) - Number(left.toLowerCase() === owner));
    repositories.push({ repository, starsToday, developers: validDevelopers });
  }
  if (!repositories.length) throw new Error('Could not read the GitHub Trending list.');
  return repositories;
}

async function fetchSource(url: string, signal?: AbortSignal, headers?: Headers) {
  const timeout = AbortSignal.timeout(10_000);
  return fetch(url, { headers, cache: 'no-store', signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
}

async function getJson<T>(url: string, schema: z.ZodType<T>, signal?: AbortSignal, headers?: Headers): Promise<T | null> {
  const response = await fetchSource(url, signal, headers);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${new URL(url).hostname} returned HTTP ${response.status}.`);
  return schema.parse(await response.json());
}

async function dailySnapshot(day: string, signal?: AbortSignal) {
  const snapshot = await getJson(`${archiveApi}?period=daily&date=${day}`, snapshotSchema, signal);
  if (!snapshot?.items.length || snapshot.date !== day) return null;
  return new Set(snapshot.items.map(({ owner, repo }) => `${owner}/${repo}`.toLowerCase()));
}

async function firstRecordedRepositories(repositories: TrendingRepository[], today: string, headers: Headers, signal?: AbortSignal) {
  const yesterday = previousDay(today);
  const [coverage, previous] = await Promise.all([
    getJson(`${archiveApi}/coverage`, coverageSchema, signal),
    dailySnapshot(yesterday, signal),
  ]);
  const earliest = coverage?.periods.find(({ period }) => period === 'daily')?.earliest_date;
  if (!earliest || !z.iso.date().safeParse(earliest).success) throw new Error('Daily Trending archive coverage is unavailable.');

  const pending = await Promise.all(repositories.filter(({ repository, developers }) => developers.length &&
    !previous?.has(repository.toLowerCase())).map(async (candidate) => {
    const details = await getJson(`${githubApi}/repos/${candidate.repository}`, repositorySchema, signal, headers);
    if (details?.full_name.toLowerCase() !== candidate.repository.toLowerCase()) return null;
    const createdOn = details.created_at.slice(0, 10);
    if (createdOn < earliest || createdOn > today || (!previous && createdOn <= yesterday)) return null;
    return { ...candidate, createdOn };
  }));
  let eligible = pending.filter((candidate) => candidate !== null);

  let day = previousDay(yesterday);
  while (eligible.some(({ createdOn }) => createdOn <= day)) {
    const dates: string[] = [];
    const oldest = eligible.reduce((first, { createdOn }) => createdOn < first ? createdOn : first, today);
    while (dates.length < 5 && day >= oldest) {
      dates.push(day);
      day = previousDay(day);
    }
    const snapshots = await Promise.all(dates.map((date) => dailySnapshot(date, signal)));
    eligible = eligible.filter(({ createdOn, repository }) => dates.every((date, index) =>
      date < createdOn || (snapshots[index] && !snapshots[index].has(repository.toLowerCase()))));
  }
  return eligible;
}

export async function collectGitHubTrending(signal?: AbortSignal, limit = 5, token?: string): Promise<SignalWithPeople[]> {
  const response = await fetchSource(trendingUrl, signal);
  if (!response.ok) throw new Error('GitHub Trending is temporarily unavailable. Try again.');

  const html = await response.text();
  const observedAt = new Date().toISOString();
  const headers = githubHeaders(token);
  const repositories = await firstRecordedRepositories(trendingRepositories(html, observedAt), observedAt.slice(0, 10), headers, signal);
  const results = new Map<string, SignalWithPeople>();
  const users = new Map<string, z.infer<typeof userSchema> | null>();
  for (const { repository, developers, starsToday, createdOn } of repositories) {
    const url = `${githubOrigin}/${repository.toLowerCase()}`;
    if (results.has(url)) continue;
    const people: SignalWithPeople['people'] = [];
    for (const login of developers) {
      if (!users.has(login)) users.set(login, await getJson(`${githubApi}/users/${login}`, userSchema, signal, headers));
      const user = users.get(login);
      const name = user?.name?.trim();
      if (user?.type !== 'User' || !name || automationName.test(name) || automationBio.test(user.bio?.trim() ?? '')) continue;
      const profileUrl = `${githubOrigin}/${login}`;
      const person = accountPerson(profileUrl, name, 'github', trendingUrl);
      if (name !== login) person.aliases = [login];
      if (user.blog) addPublicProfile(person, user.blog, profileUrl);
      if (user.twitter_username && /^[a-z\d_]{1,15}$/i.test(user.twitter_username)) {
        addProfile(person, 'x', `https://x.com/${user.twitter_username}`, profileUrl);
      }
      people.push(person);
    }
    if (people.length) results.set(url, {
      signal: { url, source: 'github-trending', title: repository, observedAt,
        extra: { repository, starsToday, historyFrom: createdOn, trendingUrl, historySourceUrl: trendingArchiveUrl } },
      people,
    });
    if (results.size >= limit) break;
  }
  return [...results.values()];
}
