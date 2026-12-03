import { scoutSources } from "@boldcap/scout/source-catalog";
import { ArrowLeft, Play } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { RadarShell } from "@/components/radar-shell";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Scout settings · Boldcap Radar" };

const runOptions = { none: "", date: "Edition date", year: "Conference year", topic: "Topic slug required" };

export default function ScoutSettings() {
  return (
    <RadarShell active="/settings/scout">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <Link href="/settings" className={cn(buttonVariants({ variant: "ghost" }), "-ml-2.5 mb-2 min-h-11 text-muted-foreground")}>
          <ArrowLeft aria-hidden="true" /> Settings
        </Link>
        <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Scout sources</h1>
        <p className="mt-3 mb-7 text-sm text-muted-foreground sm:mb-9">{process.env.RADAR_HOSTED_READ_ONLY === "true" ? "Sources tracked by Radar." : "Choose a source to run on demand from Signals."}</p>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {scoutSources.map(({ id, name, description, input }) => (
            <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-4 sm:px-5">
              <div className="min-w-0 flex-1 basis-52">
                <h2 className="font-heading text-lg">{name}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
                {input !== "none" && <p className="mt-2 text-xs font-medium text-muted-foreground">{runOptions[input]}</p>}
              </div>
              {process.env.RADAR_HOSTED_READ_ONLY !== "true" && <Link href={`/signals?run=${id}#run-scout`} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 px-3")} aria-label={`Run ${name}`}>
                <Play aria-hidden="true" /> Run
              </Link>}
            </li>
          ))}
        </ul>
      </div>
    </RadarShell>
  );
}
