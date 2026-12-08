import type { Person, PersonLink } from '@boldcap/domain/person';
import type { SignalWithPeople } from '@boldcap/domain/signal';

export async function publicResponse(url: string, signal?: AbortSignal, headers?: Headers) {
  const timeout = AbortSignal.timeout(8_000);
  try {
    const response = await fetch(url, {
      headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.ok) return response;
    await response.body?.cancel();
  } catch {
    signal?.throwIfAborted();
  }
}

export function addProfile(person: Person, kind: PersonLink['kind'], url: string, ...evidenceUrls: string[]) {
  const existing = person.links?.find((link) => link.url === url);
  if (existing) {
    existing.evidenceUrls = [...new Set([...existing.evidenceUrls, ...evidenceUrls])];
    return existing;
  }
  const link: PersonLink = { kind, url, evidenceUrls };
  (person.links ??= []).push(link);
  return link;
}

export function orcidUrl(value: string) {
  const id = value.replace(/^https?:\/\/(?:www\.)?orcid\.org\//i, '').trim().toUpperCase();
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(id)) return;
  const digits = id.replaceAll('-', '');
  const total = [...digits.slice(0, -1)].reduce((sum, digit) => (sum + Number(digit)) * 2, 0);
  const check = (12 - total % 11) % 11;
  if (digits.at(-1) === (check === 10 ? 'X' : String(check))) return `https://orcid.org/${id}`;
}

export function addPublicProfile(person: Person, value: string, ...evidence: string[]) {
  if (!URL.canParse(value)) return;
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  const github = host === 'github.com' && /^\/[a-z\d](?:[a-z\d-]{0,38})$/i.test(path);
  const linkedin = /^(?:[a-z]{2}\.)?linkedin\.com$/.test(host) && /^\/in\/[a-z\d_-]+$/i.test(path);
  if (host === 'orcid.org') {
    const profile = orcidUrl(`https://orcid.org${path}`);
    if (profile) addProfile(person, 'orcid', profile, ...evidence);
  } else if (github || linkedin) {
    addProfile(person, github ? 'github' : 'linkedin', `https://${host}${path}`, ...evidence);
  } else if (host === 'huggingface.co' && /^\/[\w.-]+$/.test(path)) {
    addProfile(person, 'hugging-face', `https://${host}${path}`, ...evidence);
  } else if ((host === 'x.com' || host === 'twitter.com') && /^\/[a-z\d_]{1,15}$/i.test(path)) {
    addProfile(person, 'x', `https://${host}${path}`, ...evidence);
  }
}

export async function inBatches<T>(items: readonly T[], size: number, apply: (item: T) => Promise<void>) {
  for (let index = 0; index < items.length; index += size) {
    await Promise.all(items.slice(index, index + size).map(apply));
  }
}

export function matchRoster(result: SignalWithPeople, names: string[]) {
  const normalize = (name: string) => name.normalize('NFC').trim().replace(/\s+/g, ' ');
  const roster = names.map(normalize);
  return roster.length === result.people.length && new Set(roster).size === roster.length &&
    result.people.every(({ name }, index) => normalize(name) === roster[index]);
}
