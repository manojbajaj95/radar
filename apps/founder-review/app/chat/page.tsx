import { readPersonReference } from "@boldcap/ingestion/person-research";
import type { Metadata } from "next";
import { z } from "zod";

import { RadarShell } from "@/components/radar-shell";
import { ReviewChat } from "@/components/review-chat";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";

export const metadata: Metadata = { title: "Chat · Boldcap Radar" };

export default async function Chat({ searchParams }: PageProps<"/chat">) {
  await assertLocalRadarPage();
  const { signal, person: requestedPerson } = await searchParams;
  const url = z.httpUrl().max(2000).safeParse(signal).data;
  const personId = z.string().min(1).max(140).safeParse(requestedPerson).data;
  const person = personId ? readPersonReference(radarDatabasePath(), personId) : null;
  const initialDraft = url ? `Research the founder or builder behind this signal. Verify their identity and role using public sources.\n\n${url}` : "";
  return (
    <RadarShell active="/chat" viewport>
      <ReviewChat key={JSON.stringify([personId, url])} initialDraft={initialDraft} person={person ?? undefined} />
    </RadarShell>
  );
}
