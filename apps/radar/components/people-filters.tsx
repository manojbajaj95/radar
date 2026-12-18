"use client";

import { humanReviewStatusSchema, type PersonStatus } from "@boldcap/domain/person";
import { options } from "@boldcap/domain/tags";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TagPicker } from "@/components/profile-tags";
import { startTransition, useOptimistic, useState } from "react";

import { PeopleSelect } from "@/components/people-select";
import { humanReviewLabels, peopleDateOptions, peopleHref, peopleSortOptions, type PeopleFilterSelection } from "@/lib/people-filters";

const reviewOptions = [
  { value: "all" as const, label: "All" },
  ...humanReviewStatusSchema.options.map((value) => ({ value, label: humanReviewLabels[value] })),
];

export function PeopleFilters({
  filters,
  statusOptions,
  pendingTags,
}: {
  pendingTags: number;
  filters: PeopleFilterSelection;
  statusOptions: { value: PersonStatus | "all"; label: string }[];
}) {
  const router = useRouter();
  const [selection, setSelection] = useOptimistic(filters);

  const [draft, setDraft] = useState(filters.tags ?? {});
  const { technical, origin, ...otherTags } = filters.tags ?? {};
  const active = Object.values(otherTags).flat();
  const keepTopLevel = {
    ...(technical ? { technical } : {}),
    ...(origin ? { origin } : {}),
  };
  const [expanded, setExpanded] = useState(false);

  function apply(next: PeopleFilterSelection) {
    startTransition(() => {
      setSelection(next);
      router.push(peopleHref(1, next), { scroll: false });
    });
  }

  function setTopLevel(group: "technical" | "origin", value: string) {
    const nextTags = { ...(selection.tags ?? {}) };
    if (value === "All") delete nextTags[group];
    else nextTags[group] = [value];
    apply({ ...selection, tags: nextTags });
  }

  return (
    <div className="mb-5">
      <div role="group" aria-label="Filter people" className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <PeopleSelect
          label="Pipeline stage"
          options={statusOptions}
          value={selection.status ?? "all"}
          onChange={(status) => apply({ ...selection, status: status === "all" ? undefined : status })}
        />
        <PeopleSelect
          label="Human review"
          options={reviewOptions}
          value={selection.humanReview ?? "all"}
          onChange={(humanReview) =>
            apply({ ...selection, humanReview: humanReview === "all" ? undefined : humanReview })
          }
        />
        <PeopleSelect
          label="Date added"
          options={peopleDateOptions}
          value={selection.date}
          onChange={(date) => apply({ ...selection, date })}
        />
        <PeopleSelect
          label="Technical background"
          options={["All", ...options.technical].map((value) => ({ value, label: value }))}
          value={selection.tags?.technical?.[0] ?? "All"}
          onChange={(value) => setTopLevel("technical", value)}
        />
        <PeopleSelect
          label="Indian origin"
          options={["All", ...options.origin].map((value) => ({ value, label: value }))}
          value={selection.tags?.origin?.[0] ?? "All"}
          onChange={(value) => setTopLevel("origin", value)}
        />
        <PeopleSelect
          label="Sort by"
          options={peopleSortOptions}
          value={selection.sort ?? "newest"}
          onChange={(sort) => apply({ ...selection, sort })}
        />
        <Button
          variant="outline"
          className="min-h-11 self-end"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          Filters{active.length ? " (" + active.length + ")" : ""}
        </Button>
      </div>
      {expanded && (
        <div className="mt-4 border-y border-border py-3">
          <p className="text-sm text-muted-foreground">
            People must match at least one tag in every selected category.
          </p>
          <TagPicker value={draft} onChange={setDraft} />
          <div className="mt-3 flex gap-2">
            <Button
              className="min-h-11"
              onClick={() => {
                apply({ ...selection, tags: draft });
                setExpanded(false);
              }}
            >
              Apply filters
            </Button>
            <Button variant="ghost" className="min-h-11" onClick={() => setDraft(keepTopLevel)}>
              Clear tags
            </Button>
          </div>
        </div>
      )}
      {pendingTags > 0 && (expanded || technical || origin || active.length > 0) && (
        <p className="mt-2 text-sm text-muted-foreground" role="status">
          Automatic tags pending for {pendingTags.toLocaleString("en")} {pendingTags === 1 ? "profile" : "profiles"}{" "}
          across People.
        </p>
      )}
      {!expanded && active.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm">
          <span>{active.join(" · ")}</span>
          <Button variant="link" onClick={() => apply({ ...selection, tags: keepTopLevel })}>
            Clear tags
          </Button>
        </div>
      )}
    </div>
  );
}
