import { createChatThread, readChatThread, updateChatThread } from "@boldcap/ingestion/chat-threads";
import { readPersonProfile } from "@boldcap/ingestion/people";
import { PersonResearchError, personIdentifierUrl } from "@boldcap/ingestion/person-research";
import { createUIMessageStream, createUIMessageStreamResponse, validateUIMessages, type UIMessageStreamWriter, type ModelMessage } from "ai";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { chatDataSchemas, type FounderChatMessage, type ResearchActivity } from "@/lib/chat";
import { MAX_INTRO_LENGTH, MAX_PDF_BYTES } from "@/lib/review";
import { readSavedResearchReview, researchReviewId } from "@/lib/server/profile-research";
import { runProfileResearch } from "@/lib/server/profile-research-run";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";

export const runtime = "nodejs";
export const maxDuration = 180;

const chatInput = z.object({
  threadId: z.uuid(),
  previousMessageId: z.string().min(1).max(140).optional(),
  personId: z.string().min(1).max(140).optional(),
  message: z.object({
    id: z.string().min(1).max(140),
    role: z.literal("user"),
    parts: z.array(z.discriminatedUnion("type", [
      z.object({ type: z.literal("text"), text: z.string() }),
      z.object({ type: z.literal("file"), mediaType: z.literal("application/pdf"), url: z.string(), filename: z.string().max(512).optional() }),
    ])).min(1).max(3),
  }),
});

type ChatWriter = UIMessageStreamWriter<FounderChatMessage>;

function streamResponse(execute: (writer: ChatWriter) => Promise<void>) {
  return createUIMessageStreamResponse({
    stream: createUIMessageStream<FounderChatMessage>({
      execute: ({ writer }) => execute(writer),
      onError(error) {
        if (error instanceof RequestError || error instanceof PersonResearchError) return error.message;
        return "The chat could not complete this turn. Try again.";
      },
    }),
  });
}

function messageText(message: FounderChatMessage) {
  const text = message.parts.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n").trim();
  if (text.length > MAX_INTRO_LENGTH) throw new RequestError("Keep each message under 8,000 characters.", 413);
  return text;
}

async function deckText(messages: FounderChatMessage[]) {
  const files = messages.flatMap(({ parts }) => parts.filter((part) => part.type === "file"));
  if (!files.length) return "";
  if (files.length > 2) throw new RequestError("Start a new chat to review another PDF.", 413);
  const { readDeck } = await import("@/lib/server/intake-pdf");
  const decks = await Promise.all(files.map((part) => {
    const prefix = "data:application/pdf;base64,";
    if (part.mediaType !== "application/pdf" || !part.url.startsWith(prefix)) throw new RequestError("Upload a text-based PDF deck.");
    const bytes = new Uint8Array(Buffer.from(part.url.slice(prefix.length), "base64"));
    if (bytes.length > MAX_PDF_BYTES) throw new RequestError("Upload a PDF of up to 4 MB.", 413);
    return readDeck(new File([bytes], part.filename || "deck.pdf", { type: part.mediaType }));
  }));
  return decks.flatMap((slides) => slides.map((slide) => slide.excerpt)).join("\n\n");
}

export async function POST(request: Request) {
  try {
    assertLocal(request);
    const { threadId, message, personId: requestedPerson, previousMessageId } = chatInput.parse(await readJson(request, 12_000_000));
    const path = radarDatabasePath();
    const thread = readChatThread(path, threadId);
    const stored = thread ? await validateUIMessages<FounderChatMessage>({
      messages: thread.messages, dataSchemas: chatDataSchemas,
    }) : [];
    const last = stored.at(-1);
    const retry = last?.role === "user" && last.id === message.id;
    const answered = last?.role === "assistant" && stored.at(-2)?.id === message.id;
    const predecessor = stored.at(answered ? -3 : retry ? -2 : -1);
    const stale = new RequestError("This chat changed in another tab. Reopen the thread to continue.", 409);
    if (predecessor?.id !== previousMessageId) throw stale;
    if (answered) return streamResponse(async (writer) => {
      writer.write({ type: "start", messageId: last.id });
      for (const part of last.parts) {
        if (part.type === "text") {
          writer.write({ type: "text-start", id: last.id });
          writer.write({ type: "text-delta", id: last.id, delta: part.text });
          writer.write({ type: "text-end", id: last.id });
        }
        if (part.type === "data-research" || part.type === "data-activity") writer.write(part);
      }
      writer.write({ type: "finish", finishReason: "stop" });
    });
    if (!retry && stored.some(({ id }) => id === message.id)) throw stale;

    const personId = thread ? thread.personId : requestedPerson;
    const person = personId ? readPersonProfile(path, personId) : null;
    if (!thread && personId && !person) throw new RequestError("This Person is no longer in Radar.", 404);
    const latest = retry ? last : message;
    const messages = retry ? stored : [...stored, latest];
    if (messages.length >= 100) throw new RequestError("This chat is full. Start a new chat.", 413);

    const briefs = messages.flatMap((message) => message.role === "assistant"
      ? message.parts.flatMap((part) => part.type === "data-research" && part.data.kind === "brief" ? [part.data.reviewId] : [])
      : []);
    const reviewId = briefs.at(-1);
    const saved = reviewId ? await readSavedResearchReview(path, reviewId) : undefined;

    const latestText = messageText(latest);
    const hasNewDeck = latest.parts.some((part) => part.type === "file");
    if (!latestText && !hasNewDeck) throw new RequestError("Enter a message or attach a PDF.");
    const deckMessage = messages.findLast((entry) => entry.role === "user" && entry.parts.some((part) => part.type === "file"));
    const extractedDeck = deckMessage ? await deckText([deckMessage]) || undefined : undefined;
    const history: ModelMessage[] = messages.slice(-13, -1).flatMap(({ role, parts }) => {
      if (role === "system") return [];
      const text = parts.flatMap((part) => {
        if (part.type === "text") return [part.text];
        if (part.type === "data-activity") {
          return part.data.flatMap((step) => step.results?.map(({ title, url }) => `${title} ${url}`) ?? []);
        }
        if (part.type === "data-research") {
          if (part.data.kind === "answer") return [part.data.reply];
          if (part.data.kind === "clarification") return [part.data.question];
          return [`Saved founder review for ${part.data.person.name}. ${part.data.personUrl}`];
        }
        return [];
      }).join("\n").slice(0, 16000);
      return text ? [{ role, content: text }] : [];
    });
    const intake = { text: latestText, personId, deckText: extractedDeck };
    const attachedPerson = person ? {
      id: person.id, name: person.name, summary: person.summary,
      profiles: person.identifiers.flatMap(({ kind, value }) => personIdentifierUrl(kind, value) ?? []).slice(0, 8),
    } : undefined;

    const title = person?.name || latestText.replace(/\s+/g, " ").slice(0, 72) || "Pitch deck";
    const update = (revision: number, next: FounderChatMessage[]) => updateChatThread(path, threadId, revision, next);
    const newThread = { id: threadId, personId, title, messages };
    const storedTurn = thread ? update(thread.revision, messages) : createChatThread(path, newThread);
    if (!storedTurn) throw stale;
    const revision = (thread?.revision ?? 0) + 1;

    return streamResponse(async (writer) => {
      const id = randomUUID();
      const response: FounderChatMessage = { id, role: "assistant", parts: [] };
      const activity = new Map<number, ResearchActivity>();
      let text = "";
      writer.write({ type: "start", messageId: id });
      function onText(delta: string) {
        if (!delta) return;
        if (!text) writer.write({ type: "text-start", id });
        text += delta;
        writer.write({ type: "text-delta", id, delta });
      }

      const data = await runProfileResearch(path, {
        ...intake, reviewId: researchReviewId(`${threadId}:${latest.id}`, { text: latestText, personId }),
        chat: { history, savedReview: saved, attachedPerson: attachedPerson ?? undefined, onText },
      }, request.signal, (step) => {
        activity.set(step.id, step);
        writer.write({ type: "data-activity", id: "tools", data: [...activity.values()] });
      }).catch((error) => {
        if (request.signal.aborted || !activity.size) throw error;
        onText("\n\nRadar couldn’t finish the response. Expand tool activity to see the results so far.");
      });
      if (activity.size) response.parts.push({ type: "data-activity", id: "tools", data: [...activity.values()] });
      if (!text.trim() && data?.kind !== "brief") {
        if (!activity.size) throw new RequestError("The model returned an empty response. Try again.", 502);
        onText("Expand tool activity to see the results. The model returned no summary.");
      }
      if (text) {
        writer.write({ type: "text-end", id });
        response.parts.push({ type: "text", text });
      }
      if (data?.kind === "brief") {
        response.parts.push({ type: "data-research", data });
        writer.write({ type: "data-research", data });
      }
      if (!update(revision, [...messages, response])) throw stale;
      writer.write({ type: "finish", finishReason: "stop" });
    });
  } catch (error) {
    return failure(
      error instanceof PersonResearchError ? new RequestError(error.message, error.status) : error,
      "The chat could not start. Check the Radar configuration and retry.",
    );
  }
}
