import { readPeoplePage } from "@boldcap/ingestion/people";
import { ArrowLeft, ArrowRight, ChevronRight, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PersonDialog } from "@/components/person-dialog";
import { PersonProfileDetails, PersonStatusBadge } from "@/components/person-profile-details";
import { RadarShell } from "@/components/radar-shell";
import { buttonVariants } from "@/components/ui/button";
import { readD1PeoplePage } from "@/lib/server/d1-browse";
import { radarD1 } from "@/lib/server/radar-d1";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "People · Boldcap Radar",
  description: "Browse people saved in Radar and view their linked Scout evidence.",
};

const pageSize = 25;

function peopleHref(page: number, personId?: string) {
  const parameters = new URLSearchParams();
  if (page > 1) parameters.set("page", String(page));
  if (personId) parameters.set("person", personId);
  return parameters.size ? `/people?${parameters}` : "/people";
}

export default async function People({ searchParams }: PageProps<"/people">) {
  await assertLocalRadarPage();
  const filters = await searchParams;
  const requestedPage = typeof filters.page === "string" && /^[1-9]\d*$/.test(filters.page) ? Number(filters.page) : 1;
  const personId = typeof filters.person === "string" ? filters.person : undefined;
  const db = await radarD1();
  const pageNumber = Number.isSafeInteger(requestedPage) ? requestedPage : 1;
  const { databaseAvailable, items, page, pageCount, profile, total } = db
    ? await readD1PeoplePage(db, pageNumber, pageSize, personId)
    : readPeoplePage(radarDatabasePath(), pageNumber, pageSize, personId);
  const first = (page - 1) * pageSize + 1;
  const count = new Intl.NumberFormat("en");

  return (
    <RadarShell active="/people">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <header className="mb-7 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 sm:mb-9">
          <h1 id="people-title" tabIndex={-1} className="font-heading text-4xl tracking-tight sm:text-5xl">People</h1>
          <p className="text-sm text-muted-foreground tabular-nums">{count.format(total)} {total === 1 ? "person" : "people"}</p>
        </header>

        {items.length ? (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">People saved in Radar</caption>
              <thead className="border-b border-border bg-muted text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-3 font-medium sm:px-5">Name</th>
                  <th scope="col" className="w-24 px-2 py-3 font-medium sm:w-32">Status</th>
                  <th scope="col" className="w-20 px-3 py-3 text-right font-medium sm:w-32 sm:px-5">Signals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((person) => (
                  <tr key={person.id} className="hover:bg-muted/60 focus-within:bg-muted/60">
                    <th scope="row" className="p-0 text-sm font-medium">
                      <Link
                        id={`person-${person.id}`}
                        href={peopleHref(page, person.id)}
                        scroll={false}
                        prefetch={false}
                        className="group/profile flex min-h-13 items-center gap-2 px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 sm:px-5"
                      >
                        <span className="min-w-0 break-words underline-offset-4 group-hover/profile:underline">{person.name}</span>
                        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary" />
                      </Link>
                    </th>
                    <td className="px-2 py-2"><PersonStatusBadge status={person.status} /></td>
                    <td className="px-3 py-2 text-right text-muted-foreground tabular-nums sm:px-5">{count.format(person.signalCount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2 sm:px-5">
              <p className="text-sm text-muted-foreground tabular-nums">
                {count.format(first)}–{count.format(first + items.length - 1)} of {count.format(total)}
              </p>
              {pageCount > 1 && (
                <nav aria-label="People pagination" className="flex items-center gap-1">
                  {page > 1 && (
                    <Link href={peopleHref(page - 1)} className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")} aria-label="Previous page">
                      <ArrowLeft aria-hidden="true" /> Previous
                    </Link>
                  )}
                  {page < pageCount && (
                    <Link href={peopleHref(page + 1)} className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")} aria-label="Next page">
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
            <h2 className="font-heading text-2xl">{databaseAvailable ? "No people saved yet" : "No Radar database yet"}</h2>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
              {databaseAvailable
                ? "People appear here when Scout ingestion can link a signal observation to a known profile identifier."
                : "Run Scout ingestion to create the local database and start collecting people."}
            </p>
          </section>
        )}

        {personId && (
          <PersonDialog
            key={personId}
            name={profile?.name ?? "Person not found"}
            closeHref={peopleHref(page)}
            triggerId={profile ? `person-${profile.id}` : undefined}
          >
            {profile ? <PersonProfileDetails profile={profile} /> : (
              <p className="mt-4 text-sm text-muted-foreground">This person could not be found in the current Radar database.</p>
            )}
          </PersonDialog>
        )}
      </div>
    </RadarShell>
  );
}
