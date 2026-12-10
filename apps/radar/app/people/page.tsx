import { humanReviewStatusSchema, personStatusSchema } from "@boldcap/domain/person";
import { readPeoplePage } from "@boldcap/ingestion/people";
import { ArrowLeft, ArrowRight, ChevronRight, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { HumanReviewForm } from "@/components/human-review-form";
import { PeopleFilters } from "@/components/people-filters";
import { PersonProfileDetails, PersonStatusBadge } from "@/components/person-profile-details";
import { PipelineStageForm } from "@/components/pipeline-stage-form";
import { PersonSheet } from "@/components/person-sheet";
import { RadarShell } from "@/components/radar-shell";
import { buttonVariants } from "@/components/ui/button";
import { humanReviewLabels, peopleDateOptions, peopleHref, personStatusLabels, type PeopleDateFilter } from "@/lib/people-filters";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "People · Boldcap Radar",
  description: "Browse people saved in Radar and view their linked Scout evidence.",
};

const pageSize = 25;
const statusOptions = (["new", "all", "meet", "watch", "pass"] as const).map((value) => ({
  value,
  label: value === "all" ? "All" : personStatusLabels[value],
}));
const indiaTimeZone = "Asia/Kolkata";
const indiaOffsetMs = (5 * 60 + 30) * 60_000;
const dateDisplay = new Intl.DateTimeFormat("en-IN", { timeZone: indiaTimeZone, dateStyle: "medium" });
const reviewDateDisplay = new Intl.DateTimeFormat("en-IN", { timeZone: indiaTimeZone, dateStyle: "medium", timeStyle: "short" });

function peopleDateRange(filter: PeopleDateFilter, now: Date) {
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

export default async function People({ searchParams }: PageProps<"/people">) {
  await assertLocalRadarPage();
  const filters = await searchParams;
  const requestedPage = typeof filters.page === "string" && /^[1-9]\d*$/.test(filters.page) ? Number(filters.page) : 1;
  const status = personStatusSchema.safeParse(filters.status).data;
  const date = peopleDateOptions.find(({ value }) => value === filters.date)?.value ?? "all";
  const humanReview = humanReviewStatusSchema.safeParse(filters.review).data;
  const selection = { status, date, humanReview };
  const dateRange = peopleDateRange(date, new Date());
  const personId = typeof filters.person === "string" ? filters.person : undefined;
  const pageNumber = Number.isSafeInteger(requestedPage) ? requestedPage : 1;
  const { databaseAvailable, items, page, pageCount, profile, total, humanReviews, pipelineStageChanges } = readPeoplePage(
    radarDatabasePath(), pageNumber, pageSize, personId, status, dateRange, humanReview,
  );
  const currentReview = humanReviews[0];
  const reviewStatus = currentReview?.status ?? "needs_review";
  const filtered = status || dateRange || humanReview;
  const first = (page - 1) * pageSize + 1;
  const count = new Intl.NumberFormat("en");

  return (
    <RadarShell active="/people">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <header className="mb-7 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 sm:mb-9">
          <h1 id="people-title" tabIndex={-1} className="font-heading text-4xl tracking-tight sm:text-5xl">People</h1>
          <p aria-live="polite" aria-atomic="true" className="text-sm text-muted-foreground tabular-nums">{count.format(total)} {total === 1 ? "person" : "people"}</p>
        </header>

        <PeopleFilters filters={selection} statusOptions={statusOptions} />

        {items.length ? (
          <div className="min-w-0 rounded-xl border border-border bg-card">
            <p className="rounded-t-xl border-b border-border px-3 py-2 text-xs text-muted-foreground min-[61rem]:hidden">
              Scroll across to see review status, dates, and signal counts.
            </p>
            <div tabIndex={0} role="region" aria-label="People directory table" className="overflow-x-auto min-[61rem]:rounded-t-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
              <table className="w-full min-w-[35rem] border-collapse text-left text-sm">
                <caption className="sr-only">People saved in Radar</caption>
                <thead className="border-b border-border bg-muted text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-3 font-medium sm:px-5">Name</th>
                    <th scope="col" className="w-24 px-2 py-3 font-medium sm:w-32">Pipeline stage</th>
                    <th scope="col" className="whitespace-nowrap px-2 py-3 font-medium">Human review</th>
                    <th scope="col" className="whitespace-nowrap px-2 py-3 font-medium sm:w-36">Date added</th>
                    <th scope="col" className="w-20 px-3 py-3 text-right font-medium sm:w-32 sm:px-5">Signals</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {items.map((person) => (
                    <tr key={person.id} className="hover:bg-muted/60 focus-within:bg-muted/60">
                      <th scope="row" className="p-0 text-sm font-medium">
                        <Link
                          id={`person-${person.id}`}
                          href={peopleHref(page, selection, person.id)}
                          scroll={false}
                          prefetch={false}
                          className="group/profile flex min-h-13 items-center gap-2 px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 sm:px-5"
                        >
                          <span className="min-w-0 [overflow-wrap:anywhere] underline-offset-4 group-hover/profile:underline">{person.name}</span>
                          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary" />
                        </Link>
                      </th>
                      <td className="px-2 py-2"><PersonStatusBadge status={person.status} /></td>
                      <td className="whitespace-nowrap px-2 py-2 text-muted-foreground">{humanReviewLabels[person.humanReviewStatus]}</td>
                      <td className="whitespace-nowrap px-2 py-2 text-muted-foreground">
                        <time dateTime={person.createdAt}>{dateDisplay.format(new Date(person.createdAt))}</time>
                      </td>
                      <td className="px-3 py-2 text-right text-muted-foreground tabular-nums sm:px-5">{count.format(person.signalCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2 sm:px-5">
              <p className="text-sm text-muted-foreground tabular-nums">
                {count.format(first)}–{count.format(first + items.length - 1)} of {count.format(total)}
              </p>
              {pageCount > 1 && (
                <nav aria-label="People pagination" className="flex items-center gap-1">
                  {page > 1 && (
                    <Link href={peopleHref(page - 1, selection)} className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")} aria-label="Previous page">
                      <ArrowLeft aria-hidden="true" /> Previous
                    </Link>
                  )}
                  {page < pageCount && (
                    <Link href={peopleHref(page + 1, selection)} className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")} aria-label="Next page">
                      Next <ArrowRight aria-hidden="true" />
                    </Link>
                  )}
                </nav>
              )}
            </div>
          </div>
        ) : (
          <section className="rounded-xl border border-border bg-card px-5 py-10 sm:px-8">
            <UsersRound aria-hidden="true" className="mb-4 size-5 text-primary" />
            <h2 className="font-heading text-2xl">
              {!databaseAvailable ? "No Radar database yet" : filtered ? "No matching people" : "No people saved yet"}
            </h2>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
              {!databaseAvailable ? "Run Scout ingestion to create the local database and start collecting people."
                : filtered ? "Choose different filters to see more people."
                : "People appear here when Scout ingestion can link a signal observation to a known profile identifier."}
            </p>
            <Link href={filtered ? "/people" : "/signals"} className={cn(buttonVariants({ variant: "outline" }), "mt-4 min-h-11")}>
              {filtered ? "Clear filters" : "View Signals"}
            </Link>
          </section>
        )}

        {personId && (
          <PersonSheet
            key={personId}
            name={profile?.name ?? "Person not found"}
            closeHref={peopleHref(page, selection)}
            triggerId={profile ? `person-${profile.id}` : undefined}
            actions={profile && (
              <>
                <Link href={`/chat?person=${encodeURIComponent(profile.id)}`} className={buttonVariants({ size: "lg", className: "min-h-11" })}>
                  Research this person
                </Link>
                <HumanReviewForm personId={profile.id} status={reviewStatus} reviewId={currentReview?.id ?? null} />
              </>
            )}
          >
            {profile ? (
              <PersonProfileDetails profile={profile} pipelineStage={
                <PipelineStageForm personId={profile.id} stage={profile.status} changeId={pipelineStageChanges[0]?.id ?? null} />
              } reviewHistory={<>
                {pipelineStageChanges.length > 0 && (
                  <details className="text-sm">
                    <summary className="min-h-11 cursor-pointer rounded-md py-3 focus-visible:outline-2 focus-visible:outline-ring">Pipeline history</summary>
                    <ol className="divide-y divide-border [overflow-wrap:anywhere]">
                      {pipelineStageChanges.map((change) => (
                        <li key={change.id} className="py-2">
                          <p>{personStatusLabels[change.previousStage]} to {personStatusLabels[change.stage]} · {change.actorName}</p>
                          <p className="text-muted-foreground">{change.feedback}</p>
                          <p className="text-xs text-muted-foreground">
                            <time dateTime={change.recordedAt}>{reviewDateDisplay.format(new Date(change.recordedAt))}</time>
                            {change.reviewId && <> · <a className="underline underline-offset-4" href={`#review-${change.reviewId}`}>Research brief</a></>}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
                {humanReviews.length > 0 && (
                  <details className="mt-3 text-sm text-muted-foreground">
                    <summary className="min-h-11 cursor-pointer rounded-md py-3 focus-visible:outline-2 focus-visible:outline-ring">Human review history</summary>
                    <ul className="space-y-2 border-l border-border pl-3 [overflow-wrap:anywhere]">
                      {humanReviews.map((review) => (
                        <li key={review.id}>
                          {review.status === "seen" ? "Marked as seen" : "Reopened"} by {review.reviewerName} · <time dateTime={review.recordedAt}>{reviewDateDisplay.format(new Date(review.recordedAt))}</time>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>} />
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">This person could not be found in the current Radar database.</p>
            )}
          </PersonSheet>
        )}
      </div>
    </RadarShell>
  );
}
