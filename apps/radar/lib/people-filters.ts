import { groups, options, required, type Tags } from "@boldcap/domain/tags";
import type { HumanReviewStatus, PersonStatus } from "@boldcap/domain/person";

export const peopleDateOptions = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "all", label: "All" },
] as const;

export type PeopleDateFilter = typeof peopleDateOptions[number]["value"];

export const peopleSortOptions = [
  { value: "newest", label: "Newest added" },
  { value: "meet_first", label: "Meet first" },
  { value: "recent_signal", label: "Recent signal" },
  { value: "signals", label: "Most signals" },
  { value: "name", label: "Name (A–Z)" },
] as const;

export type PeopleSortFilter = typeof peopleSortOptions[number]["value"];

export const humanReviewLabels: Record<HumanReviewStatus, string> = { needs_review: "Needs review", seen: "Seen" };
export const personStatusLabels: Record<PersonStatus, string> = {
  new: "New", must_meet: "Must Meet", meet: "Meet", watch: "Watch", pass: "Pass",
};

export type PeopleFilterSelection = {
  tags?: Tags;
  status?: PersonStatus;
  date: PeopleDateFilter;
  humanReview?: HumanReviewStatus;
  sort?: PeopleSortFilter;
};

export function peopleHref(page: number, { status, date, humanReview, tags, sort }: PeopleFilterSelection, personId?: string) {
  const parameters = new URLSearchParams();
  if (status) parameters.set("status", status);
  if (date !== "all") parameters.set("date", date);
  if (humanReview) parameters.set("review", humanReview);
  if (sort && sort !== "newest") parameters.set("sort", sort);
  for (const g of groups) for (const v of tags?.[g] ?? []) parameters.append(g, v);
  if (page > 1) parameters.set("page", String(page));
  if (personId) parameters.set("person", personId);
  return parameters.size ? `/people?${parameters}` : "/people";
}

const indiaOffsetMs = (5 * 60 + 30) * 60_000;

export function peopleDateRange(filter: PeopleDateFilter, now: Date) {
  if (filter === "all") return undefined;

  // Shift to India time before doing calendar arithmetic with UTC methods.
  const start = new Date(now.getTime() + indiaOffsetMs);
  start.setUTCHours(0, 0, 0, 0);
  if (filter === "week") start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  if (filter === "month") start.setUTCDate(1);
  const end = new Date(start);
  if (filter === "month") end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCDate(end.getUTCDate() + (filter === "week" ? 7 : 1));
  const midnight = (day: Date) => new Date(day.getTime() - indiaOffsetMs).toISOString();
  return { from: midnight(start), before: midnight(end) };
}

export function parseTagFilters(params: Record<string, string | string[] | undefined>) {
  const tags: Tags = {};
  for (const g of groups) {
    const raw = params[g];
    const selected = options[g].filter(v => Array.isArray(raw) ? raw.includes(v) : raw === v);
    if (selected.length && (!required(g) || selected.length === 1)) tags[g] = selected;
  }
  return tags;
}
