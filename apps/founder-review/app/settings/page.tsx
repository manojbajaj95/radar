import { ChevronRight, Radar } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { RadarShell } from "@/components/radar-shell";

export const metadata: Metadata = { title: "Settings · Boldcap Radar" };

export default function Settings() {
  return (
    <RadarShell active="/settings">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <h1 className="mb-7 font-heading text-4xl tracking-tight sm:mb-9 sm:text-5xl">Settings</h1>
        <Link href="/settings/scout" className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 hover:bg-muted focus-visible:outline-2 sm:px-5">
          <Radar aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-xl">Scout</h2>
            <p className="mt-1 text-sm text-muted-foreground">View discovery sources and their run options.</p>
          </div>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary" />
        </Link>
      </div>
    </RadarShell>
  );
}
