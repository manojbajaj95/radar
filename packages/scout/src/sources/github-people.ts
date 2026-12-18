import { z } from 'zod';
import type { Person } from '@boldcap/domain/person';
import { accountPerson } from '@boldcap/scout/result';
import { addProfile, addPublicProfile, publicResponse } from './public-metadata.ts';

const userDetails = z.object({
  type: z.literal('User'),
  login: z.string(),
  name: z.string().nullish(),
  company: z.string().nullish(),
  location: z.string().nullish(),
  twitter_username: z.string().nullish(),
  blog: z.string().nullish(),
});

export function githubHeaders(token?: string) {
  const headers = new Headers({ Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10' });
  if (token?.trim()) headers.set('Authorization', `Bearer ${token.trim()}`);
  return headers;
}

export function githubPeople(headers: Headers, signal?: AbortSignal) {
  const users = new Map<string, Promise<z.infer<typeof userDetails> | undefined>>();
  return async (login: string, evidence: string): Promise<Person> => {
    const key = login.toLowerCase();
    if (!users.has(key)) {
      users.set(key, (async () => {
        const url = `https://api.github.com/users/${encodeURIComponent(login)}`;
        const response = await publicResponse(url, signal, headers);
        const profile = userDetails.safeParse(await response?.json().catch(() => undefined));
        return profile.success && profile.data.login.toLowerCase() === key ? profile.data : undefined;
      })());
    }
    const user = await users.get(key);
    const url = `https://github.com/${login}`;
    const name = user?.name?.trim() || login;
    const person = accountPerson(url, name, 'github', evidence);
    if (name !== login) {
      person.aliases = [login];
      addProfile(person, 'github', url, url);
    }
    const company = user?.company?.trim().replace(/^@(?=[a-z\d-]+$)/i, '');
    if (company) person.companyAffiliations = [{ organizationName: company, status: 'unknown', evidenceUrls: [url] }];
    const location = user?.location?.trim();
    if (location) person.location = location;
    if (user?.blog) addPublicProfile(person, user.blog, url);
    if (user?.twitter_username && /^[a-z\d_]{1,15}$/i.test(user.twitter_username)) {
      addProfile(person, 'x', `https://x.com/${user.twitter_username}`, url);
    }
    return person;
  };
}
