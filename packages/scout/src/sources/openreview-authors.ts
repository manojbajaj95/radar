import { z } from 'zod';
import type { SignalWithPeople } from '@boldcap/domain/signal';
import { addProfile, matchRoster, publicResponse } from './public-metadata.ts';

const openReviewId = /^~[^\s@/?#]+\d$/u;
const openReviewNote = z.object({
  forum: z.string(),
  content: z.object({
    title: z.object({ value: z.string() }),
    authors: z.object({ value: z.array(z.string()) }),
    authorids: z.object({ value: z.array(z.string()) }),
  }),
});
const pageSchema = z.object({ notes: z.array(z.unknown()), count: z.number().optional() });

export function addOpenReviewAuthors(result: SignalWithPeople, names: string[], ids: string[], evidence: string[]) {
  if (ids.length !== names.length || new Set(ids).size !== ids.length || !matchRoster(result, names)) return;
  for (const [index, id] of ids.entries()) {
    if (openReviewId.test(id)) addProfile(result.people[index], 'openreview',
      `https://openreview.net/profile?id=${encodeURIComponent(id)}`, ...evidence);
  }
}

export async function addOpenReviewVenueAuthors(results: SignalWithPeople[], venue: string, signal?: AbortSignal) {
  const byForum = new Map(results.flatMap((result) => {
    const forum = result.signal.extra.forumId ?? new URL(result.signal.url).searchParams.get('id');
    return typeof forum === 'string' ? [[forum, result] as const] : [];
  }));
  const byTitle = new Map<string, SignalWithPeople | null>();
  for (const result of results) {
    if (result.signal.extra.forumId || new URL(result.signal.url).searchParams.has('id')) continue;
    const title = result.signal.title.normalize('NFC').trim();
    byTitle.set(title, byTitle.has(title) ? null : result);
  }
  if (!byForum.size && !byTitle.size) return;
  const pageSize = 500;
  for (let offset = 0; offset < results.length + pageSize; offset += pageSize) {
    const query = new URLSearchParams({ 'content.venueid': venue, limit: String(pageSize), offset: String(offset) });
    const response = await publicResponse(`https://api2.openreview.net/notes?${query}`, signal);
    const page = pageSchema.safeParse(await response?.json().catch(() => undefined));
    if (!page.success) return;
    for (const record of page.data.notes) {
      const note = openReviewNote.safeParse(record);
      if (!note.success) continue;
      const { forum, content } = note.data;
      const result = byForum.get(forum) ?? byTitle.get(content.title.value.normalize('NFC').trim());
      if (result) addOpenReviewAuthors(result, content.authors.value, content.authorids.value,
        [`https://openreview.net/forum?id=${forum}`]);
    }
    if (page.data.notes.length < pageSize || (page.data.count !== undefined && offset + pageSize >= page.data.count)) return;
  }
}
