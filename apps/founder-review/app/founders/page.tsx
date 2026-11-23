import type { Metadata } from "next";
import { Suspense } from "react";

import { AppHeader } from "@/components/app-header";
import { FounderDirectory } from "@/components/founder-directory";

export const metadata: Metadata = { title: "Founders · Boldcap" };

export default function Founders() {
  return (
    <div className="min-h-dvh bg-[#f7f7f3] text-[#20271e]">
      <AppHeader active="/founders" />
      <main className="mx-auto max-w-5xl px-5 py-6 sm:px-8 sm:py-9">
        <h1 className="mb-5 text-2xl font-semibold tracking-tight">Founders</h1>
        <Suspense fallback={<p role="status" className="text-sm text-[#53614f]">Loading founders…</p>}>
          <FounderDirectory />
        </Suspense>
      </main>
    </div>
  );
}
