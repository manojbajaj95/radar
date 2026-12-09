"use client";

import { RadarShell } from "@/components/radar-shell";
import { Button } from "@/components/ui/button";

export default function PeopleError({ retry }: { retry: () => void }) {
  return (
    <RadarShell active="/people">
      <section className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <h1 className="font-heading text-4xl tracking-tight">Couldn’t load People</h1>
        <p className="mt-3 max-w-prose text-sm leading-relaxed text-muted-foreground">Try loading the directory again. If the problem persists, check that Radar can read the configured SQLite database and that it uses the current schema.</p>
        <Button variant="outline" size="lg" className="mt-5 min-h-11" onClick={retry}>Try again</Button>
      </section>
    </RadarShell>
  );
}
