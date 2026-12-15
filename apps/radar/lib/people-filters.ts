import type { HumanReviewStatus, PersonStatus } from "@boldcap/domain/person";

export const peopleDateOptions = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "all", label: "All" },
] as const;

export type PeopleDateFilter = typeof peopleDateOptions[number]["value"];

export const humanReviewLabels: Record<HumanReviewStatus, string> = { needs_review: "Needs review", seen: "Seen" };
export const personStatusLabels: Record<PersonStatus, string> = { new: "New", watch: "Watch", meet: "Meet", pass: "Pass" };

export type PeopleFilterSelection = { status?: PersonStatus; date: PeopleDateFilter; humanReview?: HumanReviewStatus };

export function peopleHref(page: number, { status, date, humanReview }: PeopleFilterSelection, personId?: string) {
  const parameters = new URLSearchParams();
  if (status) parameters.set("status", status);
  if (date !== "all") parameters.set("date", date);
  if (humanReview) parameters.set("review", humanReview);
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
