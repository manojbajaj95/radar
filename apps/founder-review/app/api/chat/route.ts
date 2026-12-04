import { createD1ChatThread, readD1ChatThread, readD1PersonReference, updateD1ChatThread } from "@boldcap/ingestion/d1-research";
import { createChatThread, readChatThread, updateChatThread } from "@boldcap/ingestion/chat-threads";
import { PersonResearchError, readPersonReference } from "@boldcap/ingestion/person-research";
import { createUIMessageStream, createUIMessageStreamResponse, validateUIMessages } from "ai";
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { chatDataSchemas, type FounderChatMessage, type ResearchActivity } from "@/lib/chat";
import { MAX_INTRO_LENGTH, MAX_PDF_BYTES } from "@/lib/review";
import { readSavedResearchReview, researchReviewId } from "@/lib/server/profile-research";
import { runProfileResearch } from "@/lib/server/profile-research-run";
import { radarD1 } from "@/lib/server/radar-d1";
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

function streamResponse(reply: (report: (activity: ResearchActivity[]) => void) => Promise<FounderChatMessage>) {
  return createUIMessageStreamResponse({
    stream: createUIMessageStream<FounderChatMessage>({
      async execute({ writer }) {
        const message = await reply((data) => writer.write({ type: "data-activity", data, transient: true }));
        writer.write({ type: "start", messageId: message.id });
        for (const part of message.parts) {
          if (part.type === "data-research" || part.type === "data-activity") writer.write(part);
        }
        writer.write({ type: "finish", finishReason: "stop" });
      },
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
    const db = await radarD1();
    const path = radarDatabasePath();
    const thread = db ? await readD1ChatThread(db, threadId) : readChatThread(path, threadId);
    const stored = thread ? await validateUIMessages<FounderChatMessage>({
      messages: thread.messages, dataSchemas: chatDataSchemas,
    }) : [];
    const last = stored.at(-1);
    const retry = last?.role === "user" && last.id === message.id;
    const answered = last?.role === "assistant" && stored.at(-2)?.id === message.id;
    const predecessor = stored.at(answered ? -3 : retry ? -2 : -1);
    const stale = new RequestError("This chat changed in another tab. Reopen the thread to continue.", 409);
    if (predecessor?.id !== previousMessageId) throw stale;
    if (answered) return streamResponse(async () => last);
    if (!retry && stored.some(({ id }) => id === message.id)) throw stale;

    const personId = thread ? thread.personId : requestedPerson;
    const person = !thread && personId
      ? (db ? await readD1PersonReference(db, personId) : readPersonReference(path, personId)) : null;
    if (!thread && personId && !person) throw new RequestError("This Person is no longer in Radar.", 404);
    const latest = retry ? last : message;
    const messages = retry ? stored : [...stored, latest];
    if (messages.length >= 100) throw new RequestError("This chat is full. Start a new chat.", 413);

    const briefs = messages.flatMap((message) => message.role === "assistant"
      ? message.parts.flatMap((part) => part.type === "data-research" && part.data.kind === "brief" ? [part.data.reviewId] : [])
      : []);
    const reviewId = briefs.at(-1);
    const saved = reviewId ? await readSavedResearchReview(db ?? path, reviewId) : undefined;
    if (reviewId && !saved) throw new RequestError("That saved review could not be found. Start a new chat.", 404);

    const userMessages = messages.filter(({ role }) => role === "user");
    const latestText = messageText(latest);
    const text = saved || userMessages.length === 1 ? latestText
      : userMessages.slice(0, -1).map(messageText).join("\n").slice(0, 16_000);
    const clarification = !saved && userMessages.length > 1 ? latestText || undefined : undefined;
    const priorQuestion = clarification ? predecessor?.parts.find((part) =>
      part.type === "data-research" && part.data.kind === "clarification") : undefined;
    const clarificationQuestion = priorQuestion?.type === "data-research" && priorQuestion.data.kind === "clarification"
      ? priorQuestion.data.question : undefined;
    if (db && userMessages.some(({ parts }) => parts.some(({ type }) => type === "file"))) {
      throw new RequestError("Paste the relevant deck text to research in D1 Chat.", 415);
    }
    const extractedDeck = saved ? undefined : await deckText(userMessages) || undefined;
    if (!latestText && !extractedDeck && (!personId || saved)) throw new RequestError("Enter a message or attach a PDF.");
    if (saved && latest.parts.some((part) => part.type === "file")) {
      throw new RequestError("Start a new chat to review another PDF.");
    }

    const intake = { text, personId, clarification, deckText: extractedDeck };
    const discussion = saved ? {
      saved,
      context: messages.slice(0, -1).flatMap((message) => message.parts.flatMap((part) => {
        if (message.role === "user" && part.type === "text") return [`User: ${part.text}`];
        if (message.role === "assistant" && part.type === "data-research" && part.data.kind === "answer") return [`Assistant: ${part.data.reply}`];
        return [];
      })).join("\n").slice(-12_000),
    } : undefined;

    const title = person?.name || latestText.replace(/\s+/g, " ").slice(0, 72) || "Pitch deck";
    const update = (revision: number, next: FounderChatMessage[]) => db
      ? updateD1ChatThread(db, threadId, revision, next) : updateChatThread(path, threadId, revision, next);
    const newThread = { id: threadId, personId, title, messages };
    const storedTurn = thread ? await update(thread.revision, messages)
      : db ? await createD1ChatThread(db, newThread) : createChatThread(path, newThread);
    if (!storedTurn) throw stale;
    const revision = (thread?.revision ?? 0) + 1;

    return streamResponse(async (report) => {
      const activity = new Map<number, ResearchActivity>();
      const data = await runProfileResearch(db ?? path, {
        ...intake, clarificationQuestion, reviewId: researchReviewId(`${threadId}:${latest.id}`, intake), discussion,
      }, request.signal, (step) => {
        activity.set(step.id, step);
        report([...activity.values()]);
      });
      const response: FounderChatMessage = { id: randomUUID(), role: "assistant", parts: [] };
      if (activity.size) response.parts.push({ type: "data-activity", data: [...activity.values()] });
      response.parts.push({ type: "data-research", data });
      if (!await update(revision, [...messages, response])) throw stale;
      return response;
    });
  } catch (error) {
    return failure(
      error instanceof PersonResearchError ? new RequestError(error.message, error.status) : error,
      "The chat could not start. Check the Radar configuration and retry.",
    );
  }
}
