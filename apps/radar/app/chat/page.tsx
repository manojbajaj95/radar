import { readChatThreads } from "@boldcap/ingestion/chat-threads";
import { readPersonProfile, readPersonProfileForReview } from "@boldcap/ingestion/people";
import { validateUIMessages } from "ai";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { z } from "zod";

import { PersonProfileDetails } from "@/components/person-profile-details";
import { RadarShell } from "@/components/radar-shell";
import { ReviewChat } from "@/components/review-chat";
import { chatDataSchemas, type FounderChatMessage } from "@/lib/chat";
import { publicEvidenceUrl } from "@/lib/server/public-url";
import { assertLocalRadarPage, radarDatabasePath } from "@/lib/server/radar-database";

export const metadata: Metadata = { title: "Chat · Boldcap Radar" };

export default async function Chat({ searchParams }: PageProps<"/chat">) {
  await assertLocalRadarPage();
  const { signal, profile: requestedProfile, person: requestedPerson, thread: requestedThread } = await searchParams;
  const threadId = z.uuid().safeParse(requestedThread).data ?? randomUUID();
  const path = radarDatabasePath();
  const { recent, thread } = readChatThreads(path, threadId);
  const url = thread ? undefined : z.httpUrl().max(2000).safeParse(signal).data;
  const personId = thread ? thread.personId : z.string().min(1).max(140).safeParse(requestedPerson).data;
  const person = personId ? readPersonProfile(path, personId) : null;
  const profileUrl = thread || personId ? null : publicEvidenceUrl(z.httpUrl().max(2000).safeParse(requestedProfile).data);
  const initialMessages = thread ? await validateUIMessages<FounderChatMessage>({
    messages: thread.messages, dataSchemas: chatDataSchemas,
  }) : [];
  const reviewProfiles: Record<string, ReactNode> = {};
  for (const part of initialMessages.filter(({ role }) => role === "assistant").flatMap(({ parts }) => parts)) {
    if (part.type !== "data-research" || part.data.kind !== "brief" || part.data.reviewId in reviewProfiles) continue;
    const { person, reviewId } = part.data;
    const profile = readPersonProfileForReview(path, person.id, reviewId);
    reviewProfiles[reviewId] = profile?.researchBrief ? <PersonProfileDetails profile={profile} inChat /> : null;
  }
  const initialDraft = profileUrl ? `Research this person using their public profile.\n\n${profileUrl}`
    : url ? `Research the founder or builder behind this signal. Verify their identity and role using public sources.\n\n${url}`
    : !thread && person ? `Research ${person.name} using public sources.` : "";
  return (
    <RadarShell active="/chat" viewport>
      <ReviewChat key={threadId} threadId={threadId} recent={recent} initialMessages={initialMessages}
        initialDraft={initialDraft} person={person ? { id: person.id, name: person.name } : undefined}
        personProfile={person && <PersonProfileDetails profile={person} inChat />} reviewProfiles={reviewProfiles} />
    </RadarShell>
  );
}
