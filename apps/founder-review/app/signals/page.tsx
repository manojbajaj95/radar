import { readSignalsPage } from "@boldcap/ingestion/signals";
import { scoutSourceName, scoutSources } from "@boldcap/scout/source-catalog";
import { ArrowLeft, ArrowRight, ArrowUpRight, Radar } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";

import { RadarShell } from "@/components/radar-shell";
import { ScoutRunForm } from "@/components/scout-run-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/native-field";
import { readD1SignalsPage } from "@/lib/server/d1-browse";
import { radarD1 } from "@/lib/server/radar-d1";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Signals · Boldcap Radar",
  description: "Browse saved Scout evidence and run public discovery sources.",
};

const pageSize = 25;
const visibleNameCount = 6;
const count = new Intl.NumberFormat("en");
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const day = z.iso.date();

function signalsHref(page: number, filters: { source?: string; from?: string; through?: string }) {
  const parameters = new URLSearchParams();
  if (filters.source) parameters.set("source", filters.source);
  if (filters.from) parameters.set("from", filters.from);
  if (filters.through) parameters.set("through", filters.through);
  if (page > 1) parameters.set("page", String(page));
  return parameters.size ? `/signals?${parameters}` : "/signals";
}

export default async function Signals({ searchParams }: PageProps<"/signals">) {
  await assertLocalRadarPage();
  const query = await searchParams;
  const source = typeof query.source === "string" && query.source.length <= 200 ? query.source || undefined : undefined;
  const from = day.safeParse(query.from).data;
  const through = day.safeParse(query.through).data;
  const dateError = (query.from && !from) || (query.through && !through)
    ? "Use valid dates for the first-seen range."
    : from && through && from > through ? "The start date must be on or before the end date." : undefined;
  const requestedPage = typeof query.page === "string" && /^[1-9]\d*$/.test(query.page) ? Number(query.page) : 1;
  const filters = { source, from, through };
  const db = await radarD1();
  const pageNumber = Number.isSafeInteger(requestedPage) ? requestedPage : 1;
  const result = db
    ? await readD1SignalsPage(db, pageNumber, pageSize, filters)
    : readSignalsPage(radarDatabasePath(), pageNumber, pageSize, filters);
  const initialSource = scoutSources.find(({ id }) => id === query.run)?.id;
  const sourceOptions = new Set<string>(scoutSources.map(({ id }) => id));
  for (const storedSource of result?.storedSources ?? []) sourceOptions.add(storedSource);
  if (source) sourceOptions.add(source);
  const filtered = source || from || through || dateError;
  const readOnly = process.env.RADAR_HOSTED_READ_ONLY === "true";
  const first = result ? (result.page - 1) * pageSize + 1 : 1;

  return (
    <RadarShell active="/signals">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <header className="mb-7 flex flex-wrap items-baseline justify-between gap-3 sm:mb-9">
          <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Signals</h1>
          <Link href="/settings/scout" className="rounded-sm text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2">Scout sources</Link>
        </header>

        {!readOnly && <ScoutRunForm key={initialSource ?? "default"} initialSource={initialSource} />}

        <section aria-labelledby="saved-signals" className="mt-9">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <h2 id="saved-signals" className="font-heading text-2xl">Saved signals</h2>
            {!dateError && <p className="text-sm text-muted-foreground tabular-nums">
              {count.format(result?.total ?? 0)} {result?.total === 1 ? "signal" : "signals"}
            </p>}
          </div>

          <form action="/signals" className="mb-4 flex flex-wrap items-end gap-3">
            <label className="grid w-full min-w-0 gap-1.5 text-sm sm:w-56">
              <span>Source</span>
              <NativeSelect name="source" defaultValue={source ?? ""}>
                <option value="">All sources</option>
                {[...sourceOptions].map((id) => <option key={id} value={id}>{scoutSourceName(id)}</option>)}
              </NativeSelect>
            </label>
            <fieldset className="grid w-full min-w-0 grid-cols-2 gap-3 sm:w-auto">
              <legend className="sr-only">First seen date range (UTC)</legend>
              <label className="grid min-w-0 gap-1.5 text-sm">
                <span>First seen from</span>
                <Input name="from" type="date" defaultValue={from} className="px-2 sm:w-39 sm:px-3" />
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm">
                <span>First seen through</span>
                <Input name="through" type="date" defaultValue={through} className="px-2 sm:w-39 sm:px-3" />
              </label>
            </fieldset>
            <div className="flex items-center gap-1">
              <Button type="submit" variant="secondary" size="lg" className="min-h-11">Apply filters</Button>
              {filtered && <Link href="/signals" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")}>Clear</Link>}
            </div>
          </form>

          {dateError ? (
            <p role="alert" className="rounded-xl border border-border bg-card px-4 py-4 text-sm text-destructive">{dateError}</p>
          ) : result?.items.length ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <ul className="divide-y divide-border">
                {result.items.map((signal) => (
                  <li key={signal.url} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_10rem] sm:px-5">
                    <div className="min-w-0">
                      <p className="mb-1 text-xs text-muted-foreground">{scoutSourceName(signal.source)}</p>
                      <h3 className="text-base font-medium break-words">
                        <a href={signal.url} target="_blank" rel="noreferrer" className="rounded-sm text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2">
                          {signal.title} <ArrowUpRight aria-hidden="true" className="inline size-4 align-text-bottom text-primary" />
                        </a>
                      </h3>
                      {signal.people.length > 0 && (
                        <ul aria-label="Linked people" className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                          {signal.people.map(({ id, name }) => (
                            <li key={id} className="min-w-0 break-words">
                              <Link href={`/people?person=${encodeURIComponent(id)}`} prefetch={false} className="rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2">{name}</Link>
                            </li>
                          ))}
                          {signal.linkedCount > signal.people.length && <li className="text-xs text-muted-foreground">+{count.format(signal.linkedCount - signal.people.length)} linked</li>}
                        </ul>
                      )}
                      {signal.observedNames.length > 0 && (
                        <div className="mt-2 text-sm text-muted-foreground">
                          <p className="text-xs">Observed names</p>
                          <p className="mt-0.5 break-words">{signal.observedNames.slice(0, visibleNameCount).join(", ")}</p>
                          {signal.observedNames.length > visibleNameCount && (
                            <details className="mt-1">
                              <summary className="w-fit cursor-pointer rounded-sm text-xs text-primary focus-visible:outline-2">
                                Show {count.format(signal.observedNames.length - visibleNameCount)} more
                              </summary>
                              <p className="mt-1 break-words">{signal.observedNames.slice(visibleNameCount).join(", ")}</p>
                            </details>
                          )}
                        </div>
                      )}
                      {(signal.unresolvedCount > 0 || signal.conflictCount > 0) && (
                        <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                          {signal.unresolvedCount > 0 && <span>{count.format(signal.unresolvedCount)} unresolved {signal.unresolvedCount === 1 ? "observation" : "observations"}</span>}
                          {signal.conflictCount > 0 && <span>{count.format(signal.conflictCount)} identity {signal.conflictCount === 1 ? "conflict" : "conflicts"}</span>}
                        </p>
                      )}
                      {!readOnly && <Link href={`/chat?signal=${encodeURIComponent(signal.url)}`} prefetch={false} className="mt-2 inline-block rounded-sm text-xs text-primary underline-offset-4 hover:underline focus-visible:outline-2">
                        Research in chat
                      </Link>}
                    </div>
                    <dl className="flex flex-wrap gap-x-3 gap-y-2 text-xs text-muted-foreground sm:block sm:space-y-2">
                      <div>
                        <dt>First seen</dt>
                        <dd className="mt-0.5 text-sm text-foreground"><time dateTime={signal.firstSeenAt}>{date.format(new Date(signal.firstSeenAt))}</time></dd>
                      </div>
                      {signal.occurredAt && <div>
                        <dt>Signal date</dt>
                        <dd className="mt-0.5 text-sm text-foreground"><time dateTime={signal.occurredAt}>{date.format(new Date(signal.occurredAt))}</time></dd>
                      </div>}
                    </dl>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-2 sm:px-5">
                <p className="text-sm text-muted-foreground tabular-nums">{count.format(first)}–{count.format(first + result.items.length - 1)} of {count.format(result.total)}</p>
                {result.pageCount > 1 && <nav aria-label="Signals pagination" className="flex items-center gap-1">
                  {result.page > 1 && <Link href={signalsHref(result.page - 1, filters)} className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")} aria-label="Previous page">
                    <ArrowLeft aria-hidden="true" /> Previous
                  </Link>}
                  {result.page < result.pageCount && <Link href={signalsHref(result.page + 1, filters)} className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")} aria-label="Next page">
                    Next <ArrowRight aria-hidden="true" />
                  </Link>}
                </nav>}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-border bg-card px-5 py-9">
              <Radar aria-hidden="true" className="mb-3 size-5 text-primary" />
              <h3 className="font-heading text-xl">{filtered && result ? "No matching signals" : "No signals saved yet"}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{filtered && result
                ? "Clear the filters or try a different source or date range."
                : "Run Scout above to collect signals into the local database."}</p>
            </div>
          )}
        </section>
      </div>
    </RadarShell>
  );
}
