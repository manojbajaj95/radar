import type { Metadata } from "next";

import { RadarShell } from "@/components/radar-shell";
import { changelogEntries } from "@/lib/changelog";
import { assertLocalRadarPage } from "@/lib/server/radar-database";

export const metadata: Metadata = { title: "Changelog · Boldcap Radar" };

const entryDateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function formatEntryDate(date: string) {
  return entryDateFormat.format(new Date(`${date}T00:00:00Z`));
}

export default async function ChangelogPage() {
  await assertLocalRadarPage();
  return (
    <RadarShell active="/changelog">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <h1 className="mb-7 font-heading text-4xl tracking-tight sm:mb-9 sm:text-5xl">Changelog</h1>
        <ol className="divide-y divide-border rounded-xl border border-border bg-card">
          {changelogEntries.map((entry) => (
            <li key={entry.date} className="grid gap-1.5 px-4 py-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6 sm:px-5 sm:py-5">
              <time dateTime={entry.date} className="text-sm text-muted-foreground tabular-nums sm:pt-1">
                {formatEntryDate(entry.date)}
              </time>
              <div className="min-w-0">
                <h2 className="font-heading text-xl">{entry.title}</h2>
                <p className="mt-1 max-w-[68ch] text-sm leading-relaxed text-muted-foreground">{entry.summary}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </RadarShell>
  );
}
