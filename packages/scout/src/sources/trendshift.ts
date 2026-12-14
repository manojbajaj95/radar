import { z } from 'zod';
import { githubHeaders, githubPeople } from './github-people.ts';
import { inBatches, publicResponse } from './public-metadata.ts';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { githubOrigin } from '@boldcap/scout/github-trending-candidate';
import { trendshiftCandidateSchema, trendshiftRepositoryUrl, trendshiftTopicSchema, trendshiftTopicUrl } from '@boldcap/scout/trendshift-candidate';

export async function collectTrendshift(topicInput: string, signal?: AbortSignal, limit = 5, token?: string): Promise<SignalWithPeople[]> {
  const topic = trendshiftTopicSchema.parse(topicInput);
  const topicUrl = trendshiftTopicUrl(topic);
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(topicUrl, {
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Trendshift returned HTTP ${response.status}.`);
  const html = await response.text();
  const observedAt = new Date().toISOString();
  const main = html.match(/<h1\b[^>]*>[^<]*<\/h1>([\s\S]*)/i)?.[1];
  if (!main) throw new Error('Could not read the Trendshift topic page.');

  // Read visible topic cards. Header, sponsor, and sidebar links do not have this card title markup.
  const links = main.matchAll(/<a\b[^>]*href="\/repositories\/(\d+)"[^>]*>\s*([\w.-]+\/[\w.-]+)\s*(?=<span class="relative inline-block size-0)/gi);
  const candidates = new Map<string, SignalWithPeople>();
  for (const [, repositoryId, repository] of links) {
    const candidate = trendshiftCandidateSchema.safeParse({ source: 'trendshift', repository, repositoryId, topic, observedAt });
    if (!candidate.success) continue;
    const url = trendshiftRepositoryUrl(candidate.data);
    if (!candidates.has(url)) candidates.set(url, {
      signal: { url, source: 'trendshift', title: repository, observedAt,
        extra: { repository, repositoryId, topic, topicUrl, repositoryUrl: `${githubOrigin}/${repository}` } },
      people: [],
    });
    if (candidates.size >= limit) break;
  }
  if (!candidates.size && /Load more repositories/i.test(main)) throw new Error('Could not read the Trendshift topic cards.');
  const results = [...candidates.values()];
  const headers = githubHeaders(token);
  const profile = githubPeople(headers, signal);
  const contributorsSchema = z.array(z.object({ login: z.string().regex(/^[a-z\d-]+$/i), type: z.string() }));
  await inBatches(results, 4, async (result) => {
    const repository = result.signal.extra.repository;
    const url = `https://api.github.com/repos/${repository}/contributors?per_page=5`;
    const response = await publicResponse(url, signal, headers);
    const contributors = contributorsSchema.safeParse(await response?.json().catch(() => undefined));
    if (!contributors.success) return;
    result.people = await Promise.all(contributors.data
      .filter(({ login, type }) => type === 'User' && !/(?:^|-)bot$/i.test(login))
      .map(({ login }) => profile(login, url)));
  });
  if (results.length && !results.some(result => result.people.length)) {
    throw new Error('No GitHub contributors were available for these repositories. Check GitHub API access and quota.');
  }
  return results.filter(result => result.people.length);
}
