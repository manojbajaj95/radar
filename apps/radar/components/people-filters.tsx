"use client";

import { humanReviewStatusSchema, type PersonStatus } from "@boldcap/domain/person";
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";

import { NativeSelect } from "@/components/ui/native-field";
import { humanReviewLabels, peopleDateOptions, peopleHref, type PeopleFilterSelection } from "@/lib/people-filters";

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
    <div role="group" aria-label="Filter people" className="mb-4 grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
      <label className="grid min-w-0 gap-1.5 text-sm font-medium sm:w-32">
        Status
        <NativeSelect name="status" value={selection.status ?? "all"} onChange={(event) => {
          const status = statusOptions.find(({ value }) => value === event.target.value)?.value;
          apply({ ...selection, status: status === "all" ? undefined : status });
        }}>
          {statusOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </label>
      <label className="grid min-w-0 gap-1.5 text-sm font-medium sm:w-40">
        Human review
        <NativeSelect name="review" value={selection.humanReview ?? "all"} onChange={(event) => {
          const humanReview = humanReviewStatusSchema.safeParse(event.target.value).data;
          apply({ ...selection, humanReview });
        }}>
          <option value="all">All</option>
          {humanReviewStatusSchema.options.map((value) => <option key={value} value={value}>{humanReviewLabels[value]}</option>)}
        </NativeSelect>
      </label>
      <label className="col-span-2 grid min-w-0 gap-1.5 text-sm font-medium sm:w-40">
        Date added
        <NativeSelect name="date" value={selection.date} onChange={(event) => {
          const date = peopleDateOptions.find(({ value }) => value === event.target.value)?.value ?? "all";
          apply({ ...selection, date });
        }}>
          {peopleDateOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </label>
    </div>
  );
}
