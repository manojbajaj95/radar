import { readD1ChatThreads, readD1PersonReference } from "@boldcap/ingestion/d1-research";
import { readChatThreads } from "@boldcap/ingestion/chat-threads";
import { readPersonProfileForReview } from "@boldcap/ingestion/people";
import { readPersonReference } from "@boldcap/ingestion/person-research";
import { validateUIMessages } from "ai";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { z } from "zod";

import { PersonProfileDetails } from "@/components/person-profile-details";
import { RadarShell } from "@/components/radar-shell";
import { ReviewChat } from "@/components/review-chat";
import { chatDataSchemas, type FounderChatMessage } from "@/lib/chat";
import { readD1Profile } from "@/lib/server/d1-browse";
import { radarD1 } from "@/lib/server/radar-d1";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";

export const metadata: Metadata = { title: "Chat · Boldcap Radar" };

export default async function Chat({ searchParams }: PageProps<"/chat">) {
  await assertLocalRadarPage();
  const { signal, person: requestedPerson, thread: requestedThread } = await searchParams;
  const threadId = z.uuid().safeParse(requestedThread).data ?? randomUUID();
  const path = radarDatabasePath();
  const db = await radarD1();
  const { recent, thread } = db ? await readD1ChatThreads(db, threadId) : readChatThreads(path, threadId);
  const url = thread ? undefined : z.httpUrl().max(2000).safeParse(signal).data;
  const personId = thread ? thread.personId : z.string().min(1).max(140).safeParse(requestedPerson).data;
  const person = personId ? (db ? await readD1PersonReference(db, personId) : readPersonReference(path, personId)) : null;
  const initialMessages = thread ? await validateUIMessages<FounderChatMessage>({
    messages: thread.messages, dataSchemas: chatDataSchemas,
  }) : [];
  const reviewProfiles: Record<string, ReactNode> = {};
  for (const part of initialMessages.filter(({ role }) => role === "assistant").flatMap(({ parts }) => parts)) {
    if (part.type !== "data-research" || part.data.kind !== "brief" || part.data.reviewId in reviewProfiles) continue;
    const { person, reviewId } = part.data;
    const profile = db ? await readD1Profile(db, person.id, reviewId) : readPersonProfileForReview(path, person.id, reviewId);
    reviewProfiles[reviewId] = profile?.researchBrief ? <PersonProfileDetails profile={profile} inChat /> : null;
  }
  const initialDraft = url ? `Research the founder or builder behind this signal. Verify their identity and role using public sources.\n\n${url}` : "";
  return (
    <RadarShell active="/chat" viewport>
      <ReviewChat key={threadId} threadId={threadId} recent={recent} initialMessages={initialMessages}
        allowPdf={!db} initialDraft={initialDraft} person={person ?? undefined} reviewProfiles={reviewProfiles} />
    </RadarShell>
  );
}
