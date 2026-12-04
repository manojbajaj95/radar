"use client";

import type { PersonStatus } from "@boldcap/domain/person";
import { useRouter } from "next/navigation";
import { startTransition, useOptimistic } from "react";

import { NativeSelect } from "@/components/ui/native-field";
import { peopleDateOptions, peopleHref, type PeopleDateFilter } from "@/lib/people-filters";

type Filters = { status?: PersonStatus; date: PeopleDateFilter };

export function PeopleFilters({ filters, statusOptions }: {
  filters: Filters;
  statusOptions: { value: PersonStatus | "all"; label: string }[];
}) {
  const router = useRouter();
  const [selection, setSelection] = useOptimistic(filters);

  function apply(next: Filters) {
    startTransition(() => {
      setSelection(next);
      router.push(peopleHref(1, next.status, next.date), { scroll: false });
    });
  }

  return (
    <div role="group" aria-label="Filter people" className="mb-4 flex flex-wrap items-end justify-end gap-3">
      <label className="grid min-w-28 gap-1.5 text-sm font-medium">
        Status
        <NativeSelect name="status" value={selection.status ?? "all"} onChange={(event) => {
          const status = statusOptions.find(({ value }) => value === event.target.value)?.value;
          apply({ ...selection, status: status === "all" ? undefined : status });
        }}>
          {statusOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
      </label>
      <label className="grid min-w-36 gap-1.5 text-sm font-medium">
        Date Added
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
