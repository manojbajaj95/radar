import type { SignalWithPeople } from '@boldcap/domain/signal';
import { z } from 'zod';
import { accountPerson } from '../result.ts';

const endpoint = 'https://api.producthunt.com/v2/api/graphql';
const timeZone = 'America/Los_Angeles';
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' });
const offsetFormat = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' });
const query = `
  query DailyLaunches($start: DateTime!, $end: DateTime!, $after: String) {
    posts(first: 50, after: $after, postedAfter: $start, postedBefore: $end, order: NEWEST) {
      nodes { id name url website makers { name url } }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

export const productHuntDateSchema = z.iso.date();

const pageSchema = z.object({
  errors: z.array(z.unknown()).optional(),
  data: z.object({
    posts: z.object({
      nodes: z.array(z.object({
        id: z.string().min(1),
        name: z.string().trim().min(1),
        url: z.httpUrl(),
        website: z.httpUrl().optional().catch(undefined),
        makers: z.array(z.object({ name: z.string().trim(), url: z.string() })),
      })),
      pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
    }),
  }).optional(),
});

function shiftDate(date: string, days: number) {
  const midnight = new Date(`${date}T00:00:00Z`);
  midnight.setUTCDate(midnight.getUTCDate() + days);
  return midnight.toISOString().split('T')[0];
}

function pacificMidnight(date: string) {
  // At 08:00 UTC it is midnight or 01:00 Pacific, before the local DST change.
  const reference = new Date(`${date}T08:00:00Z`);
  const offset = offsetFormat.formatToParts(reference).find(({ type }) => type === 'timeZoneName')?.value;
  return new Date(`${date}T00:00:00${offset?.slice(3)}`).toISOString();
}

function canonicalUrl(url: string) {
  const canonical = new URL(url);
  canonical.search = '';
  canonical.hash = '';
  return canonical.href;
}

export async function collectProductHunt({ date, token }: { date?: string; token?: string }): Promise<SignalWithPeople[]> {
  const accessToken = token?.trim();
  if (!accessToken) throw new Error('Set PRODUCT_HUNT_TOKEN to run the Product Hunt preview.');
  const now = new Date();
  const edition = productHuntDateSchema.parse(date ?? shiftDate(dayFormat.format(now), -1));
  const start = pacificMidnight(edition);
  const end = pacificMidnight(shiftDate(edition, 1));
  const results = new Map<string, SignalWithPeople>();
  const cursors = new Set<string>();
  let after: string | null = null;

  while (true) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      redirect: 'error',
      body: JSON.stringify({ query, variables: { start, end, after } }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new Error(`Product Hunt returned HTTP ${response.status}.`);
    const page = pageSchema.safeParse(await response.json().catch(() => undefined));
    if (!page.success || page.data.errors?.length || !page.data.data) {
      throw new Error('Product Hunt returned an invalid or unsuccessful GraphQL response.');
    }

    const { nodes, pageInfo } = page.data.data.posts;
    for (const post of nodes) {
      if (results.has(post.id)) continue;
      const url = canonicalUrl(post.url);
      const people = post.makers.filter(({ name }) => name).map((maker) => {
        const profileUrl = z.httpUrl().safeParse(maker.url);
        return profileUrl.success
          ? accountPerson(canonicalUrl(profileUrl.data), maker.name, 'other', url)
          : { name: maker.name };
      });
      results.set(post.id, {
        signal: {
          url, source: 'product-hunt', title: post.name, occurredAt: edition, observedAt: now.toISOString(),
          extra: { postId: post.id, ...(post.website && { website: post.website }) },
        },
        people,
      });
    }

    if (!pageInfo.hasNextPage) return [...results.values()];
    after = pageInfo.endCursor;
    if (!after || cursors.has(after)) throw new Error('Product Hunt returned an invalid pagination cursor.');
    cursors.add(after);
  }
}
