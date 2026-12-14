import { readScoutRunTiming } from "@boldcap/ingestion/scout-schedule";
import { scoutSources } from "@boldcap/scout/source-catalog";
import { ArrowLeft, Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { RadarShell } from "@/components/radar-shell";
import { buttonVariants } from "@/components/ui/button";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Scout settings · Boldcap Radar" };

const runOptions = { none: "", date: "Edition date", year: "Conference year", topic: "Topic slug required" };
const runTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
});

const cadenceGroups = [
  { id: "daily", label: "Daily", detail: "Radar queues these at the start of each UTC day when the worker is running and scheduling is enabled. Hugging Face checks the previous three UTC dates." },
  { id: "yearly", label: "Yearly", detail: "Run on demand for a selected conference year." },
  { id: "biennial", label: "Every two years", detail: "Run on demand for an odd-year conference edition." },
  { id: "some-years", label: "Some years", detail: "Run on demand for a year with published proceedings." },
  { id: "on-demand", label: "On demand", detail: "Run when you want the current snapshot for a topic." },
] as const;

export default async function ScoutSettings() {
  await assertLocalRadarPage();
  const { lastCompleted, dailySources, nextDailyRun } = readScoutRunTiming(
    radarDatabasePath(), process.env.RADAR_SCOUT_SCHEDULE === "1",
  );
  return (
    <RadarShell active="/settings/scout">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <Link href="/settings" className={cn(buttonVariants({ variant: "ghost" }), "-ml-2.5 mb-2 min-h-11 text-muted-foreground")}>
          <ArrowLeft aria-hidden="true" /> Settings
        </Link>
        <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Scout sources</h1>
        <div className="mt-8 space-y-8">
          {cadenceGroups.map(({ id: cadence, label, detail }) => (
            <section key={cadence} aria-labelledby={`cadence-${cadence}`}>
              <h2 id={`cadence-${cadence}`} className="font-heading text-2xl">{label}</h2>
              <p className="mt-1 mb-3 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">{detail}</p>
              <ul className="divide-y divide-border rounded-xl border border-border bg-card">
                {scoutSources.filter((source) => source.cadence === cadence).map(({ id, name, description, input }) => {
                  const lastRun = lastCompleted.get(id);
                  const nextRun = dailySources.has(id) ? nextDailyRun : null;
                  return (
                    <li key={id} className="grid items-start gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4 sm:px-5">
                      <div className="min-w-0">
                        <h3 className="font-heading text-lg">{name}</h3>
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
                        {input !== "none" && <p className="mt-2 text-xs font-medium text-muted-foreground">{runOptions[input]}</p>}
                        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                          <div>
                            <dt className="text-xs text-muted-foreground">Last successful run</dt>
                            <dd className="mt-0.5 tabular-nums">{lastRun ? <>{lastRun.queued && "Queued "}<time dateTime={lastRun.time}>{runTime.format(new Date(lastRun.time))}</time></> : "No completed runs"}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-muted-foreground">Next scheduled run</dt>
                            <dd className="mt-0.5 tabular-nums">{nextRun ? <time dateTime={nextRun}>{runTime.format(new Date(nextRun))}</time> : dailySources.has(id) ? "Scheduling disabled" : "On demand"}</dd>
                          </div>
                        </dl>
                      </div>
                      <Link href={`/signals?run=${id}#run-scout`} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 justify-self-start px-3")} aria-label={`Run ${name}`}>
                        <Play aria-hidden="true" /> Run
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <section aria-labelledby="paused-sources">
            <h2 id="paused-sources" className="font-heading text-2xl">Paused sources</h2>
            <p className="mt-2 text-sm text-muted-foreground">Hacker News returned handles without names. COLM (3/5) and CVPR (2/5) fell below the four-out-of-five profile threshold in the pilot. Historical signals remain available.</p>
            <p className="mt-2 text-sm text-muted-foreground">Product Hunt is disabled, including the CLI preview.</p>
          </section>
        </div>
      </div>
    </RadarShell>
  );
}
