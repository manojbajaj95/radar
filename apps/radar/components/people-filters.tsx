"use client";

import { humanReviewStatusSchema, type PersonStatus } from "@boldcap/domain/person";
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";

import { PeopleSelect } from "@/components/people-select";
import { humanReviewLabels, peopleDateOptions, peopleHref, type PeopleFilterSelection } from "@/lib/people-filters";

const reviewOptions = [
  { value: "all" as const, label: "All" },
  ...humanReviewStatusSchema.options.map((value) => ({ value, label: humanReviewLabels[value] })),
];

export function PeopleFilters({ filters, statusOptions }: {
  filters: PeopleFilterSelection;
  statusOptions: { value: PersonStatus | "all"; label: string }[];
}) {
  const router = useRouter();
  const [selection, setSelection] = useOptimistic(filters);

  function apply(next: PeopleFilterSelection) {
    startTransition(() => {
      setSelection(next);
      router.push(peopleHref(1, next), { scroll: false });
    });
  }

  return (
    <div role="group" aria-label="Filter people" className="mb-5 grid max-w-lg grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
      <PeopleSelect label="Pipeline stage" options={statusOptions} value={selection.status ?? "all"}
        onChange={(status) => apply({ ...selection, status: status === "all" ? undefined : status })} />
      <PeopleSelect label="Human review" options={reviewOptions} value={selection.humanReview ?? "all"}
        onChange={(humanReview) => apply({ ...selection, humanReview: humanReview === "all" ? undefined : humanReview })} />
      <PeopleSelect label="Date added" options={peopleDateOptions} value={selection.date}
        onChange={(date) => apply({ ...selection, date })} />
    </div>
  );
}
