import type { searchRadarPeople } from "@boldcap/ingestion/people";
import { z } from "zod";

export const peopleQueryLimit = 400;
export const peopleQuerySchema = z.string().trim().min(1).max(peopleQueryLimit);

export type PublicPersonCandidate = { title: string; url: string; excerpt?: string };
export type PeopleSearchResponse = {
  people: ReturnType<typeof searchRadarPeople>;
  publicPeople?: PublicPersonCandidate[] | null;
};

export function publicPeopleHref(query: string) {
  return `/search?${new URLSearchParams({ q: query })}`;
}

export function researchPublicPersonHref(profile: string) {
  return `/chat?${new URLSearchParams({ profile })}`;
}
