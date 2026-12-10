import { listProductFeedback } from "@boldcap/ingestion/product-feedback";
import type { Metadata } from "next";

import { FeedbackDialog } from "@/components/feedback-dialog";
import { RadarShell } from "@/components/radar-shell";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";

import { FeedbackBoard } from "./feedback-board";

export const metadata: Metadata = { title: "Feedback · Boldcap Radar" };

export default async function FeedbackPage() {
  await assertLocalRadarPage();
  const items = listProductFeedback(radarDatabasePath());
  return (
    <RadarShell active="/feedback">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Feedback</h1>
          <FeedbackDialog />
        </div>
        <FeedbackBoard items={items} />
      </div>
    </RadarShell>
  );
}
