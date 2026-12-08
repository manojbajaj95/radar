"use client";

import { RadarShell } from "@/components/radar-shell";
import { Button } from "@/components/ui/button";

export default function SignalsError({ reset }: { reset: () => void }) {
  return (
    <RadarShell active="/signals">
      <section className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <h1 className="font-heading text-4xl tracking-tight">Couldn’t load Signals</h1>
        <p className="mt-3 text-sm text-muted-foreground">Check that Radar can read the configured SQLite database and that it uses the current schema.</p>
        <Button variant="outline" size="lg" className="mt-5 min-h-11" onClick={reset}>Try again</Button>
      </section>
    </RadarShell>
  );
}
