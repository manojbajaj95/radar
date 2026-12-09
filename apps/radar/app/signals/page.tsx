import { readSignalsPage } from "@boldcap/ingestion/signals";
import { scoutSourceName, scoutSources } from "@boldcap/scout/source-catalog";
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight, Radar } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { RadarShell } from "@/components/radar-shell";
import { ScoutRunForm } from "@/components/scout-run-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-field";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Signals · Boldcap Radar",
  description: "Browse saved Scout evidence and run public discovery sources.",
};

const pageSize = 25;
const count = new Intl.NumberFormat("en");
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const periodOptions = [
  { value: "all", label: "All" },
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
] as const;
type Period = typeof periodOptions[number]["value"];

function firstSeenRange(period: Period, now = new Date()) {
  if (period === "all") return {};
  const from = new Date(now);
  if (period === "week") from.setUTCDate(from.getUTCDate() - (from.getUTCDay() + 6) % 7);
  if (period === "month") from.setUTCDate(1);
  return { from: from.toISOString().slice(0, 10), through: now.toISOString().slice(0, 10) };
}

function signalsHref(page: number, filters: { source?: string; period: Period }) {
  const parameters = new URLSearchParams();
  if (filters.source) parameters.set("source", filters.source);
  if (filters.period !== "all") parameters.set("period", filters.period);
  if (page > 1) parameters.set("page", String(page));
  return parameters.size ? `/signals?${parameters}` : "/signals";
}

export default async function Signals({ searchParams }: PageProps<"/signals">) {
  await assertLocalRadarPage();
  const query = await searchParams;
  const source = typeof query.source === "string" && query.source.length <= 200 ? query.source || undefined : undefined;
  const period = periodOptions.find(({ value }) => value === query.period)?.value ?? "all";
  const requestedPage = typeof query.page === "string" && /^[1-9]\d*$/.test(query.page) ? Number(query.page) : 1;
  const filters = { source, period };
  const pageNumber = Number.isSafeInteger(requestedPage) ? requestedPage : 1;
  const result = readSignalsPage(radarDatabasePath(), pageNumber, pageSize, { source, ...firstSeenRange(period) });
  const initialSource = scoutSources.find(({ id }) => id === query.run)?.id;
  const sourceOptions = new Set<string>(scoutSources.map(({ id }) => id));
  for (const storedSource of result?.storedSources ?? []) sourceOptions.add(storedSource);
  if (source) sourceOptions.add(source);
  const filtered = source || period !== "all";
  const first = result ? (result.page - 1) * pageSize + 1 : 1;

  return (
    <RadarShell active="/signals">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <header className="mb-7 flex flex-wrap items-baseline justify-between gap-3 sm:mb-9">
          <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Signals</h1>
          <Link href="/settings/scout" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 text-primary")}>Scout sources <ChevronRight aria-hidden="true" /></Link>
        </header>

        <ScoutRunForm key={initialSource ?? "default"} initialSource={initialSource} />

        <section aria-labelledby="saved-signals" className="mt-9">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
            <h2 id="saved-signals" className="font-heading text-2xl">Saved signals</h2>
            <p className="text-sm text-muted-foreground tabular-nums">
              {count.format(result?.total ?? 0)} {result?.total === 1 ? "signal" : "signals"}
            </p>
          </div>

          <form key={signalsHref(1, filters)} action="/signals" method="get" aria-label="Filter saved signals" className="mb-4 grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
            <label className="grid w-full min-w-0 gap-1.5 text-sm sm:w-56">
              <span>Source</span>
              <NativeSelect name="source" defaultValue={source ?? ""}>
                <option value="">All sources</option>
                {[...sourceOptions].map((id) => <option key={id} value={id}>{scoutSourceName(id)}</option>)}
              </NativeSelect>
            </label>
            <label className="grid w-full min-w-0 gap-1.5 text-sm sm:w-42">
              <span>First seen (UTC)</span>
              <NativeSelect name="period" defaultValue={period}>
                {periodOptions.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </NativeSelect>
            </label>
            <div className="col-span-2 flex items-center gap-1">
              <Button type="submit" variant="secondary" size="lg" className="min-h-11">Apply</Button>
              {filtered && <Link href="/signals" className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")}>Clear</Link>}
            </div>
          </form>

          {result?.items.length ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <ul className="divide-y divide-border">
                {result.items.map((signal) => (
                  <li key={signal.url} className="grid gap-3 px-4 py-5 sm:grid-cols-[minmax(0,1fr)_8rem] sm:gap-x-6 sm:px-5">
                    <div className="min-w-0">
                      <p className="mb-1.5 text-xs font-medium text-muted-foreground">{scoutSourceName(signal.source)}</p>
                      <h3 className="text-base leading-snug font-semibold [overflow-wrap:anywhere]">
                        <a href={signal.url} target="_blank" rel="noreferrer" className="rounded-sm text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2">
                          {signal.title} <ArrowUpRight aria-hidden="true" className="inline size-4 align-text-bottom text-primary" />
                        </a>
                      </h3>
                      {(signal.people.length > 0 || signal.observedNames.length > 0) && (
                        <ul aria-label="People associated with this signal" className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1.5 text-sm">
                          {signal.people.map(({ id, name }) => (
                            <li key={id} className="min-w-0 [overflow-wrap:anywhere]">
                              <Link href={`/people?person=${encodeURIComponent(id)}`} prefetch={false} className="rounded-sm font-medium text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary focus-visible:outline-2">{name}</Link>
                            </li>
                          ))}
                          {signal.observedNames.map((name) => (
                            <li key={`observed:${name}`} className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">{name}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <dl className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-2 text-xs text-muted-foreground tabular-nums sm:block sm:space-y-2 sm:border-0 sm:pt-0">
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
                ? "Clear the filters or try a different source or period."
                : "Run Scout above to collect signals into the local database."}</p>
            </div>
          )}
        </section>
      </div>
    </RadarShell>
  );
}
