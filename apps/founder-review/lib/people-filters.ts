import type { PersonStatus } from "@boldcap/domain/person";

export const peopleDateOptions = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "all", label: "All" },
] as const;

export type PeopleDateFilter = typeof peopleDateOptions[number]["value"];

export function peopleHref(page: number, status: PersonStatus | undefined, date: PeopleDateFilter, personId?: string) {
  const parameters = new URLSearchParams();
  if (status) parameters.set("status", status);
  if (date !== "all") parameters.set("date", date);
  if (page > 1) parameters.set("page", String(page));
  if (personId) parameters.set("person", personId);
  return parameters.size ? `/people?${parameters}` : "/people";
}
