import { PersonResearchError } from "@boldcap/ingestion/person-research";
import { createUIMessageStream, createUIMessageStreamResponse, validateUIMessages } from "ai";
import { z } from "zod";

import { chatResearchSchema, type FounderChatMessage } from "@/lib/chat";
import { MAX_INTRO_LENGTH, MAX_PDF_BYTES } from "@/lib/review";
import { readDeck } from "@/lib/server/intake-pdf";
import { readSavedResearchReview, researchReviewId } from "@/lib/server/profile-research";
import { runProfileResearch } from "@/lib/server/profile-research-run";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { assertLocal, failure, readJson, RequestError } from "@/lib/server/request";

export const runtime = "nodejs";
export const maxDuration = 180;

const chatInput = z.object({
  messages: z.array(z.unknown()).min(1).max(100),
  personId: z.string().min(1).max(140).optional(),
});

function messageText(message: FounderChatMessage) {
  const text = message.parts.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n").trim();
  if (text.length > MAX_INTRO_LENGTH) throw new RequestError("Keep each message under 8,000 characters.", 413);
  return text;
}

async function deckText(messages: FounderChatMessage[]) {
  const files = messages.flatMap(({ parts }) => parts.filter((part) => part.type === "file"));
  if (files.length > 2) throw new RequestError("Start a new chat to review another PDF.", 413);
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
    const { messages: received, personId } = chatInput.parse(await readJson(request, 12_000_000));
    const messages = await validateUIMessages<FounderChatMessage>({
      messages: received, dataSchemas: { research: chatResearchSchema },
    });
    const latest = messages.at(-1);
    if (latest?.role !== "user") throw new RequestError("Send a message to start or continue the review.");

    const path = radarDatabasePath();
    const briefs = messages.flatMap((message) => message.role === "assistant"
      ? message.parts.flatMap((part) => part.type === "data-research" && part.data.kind === "brief" ? [part.data.reviewId] : [])
      : []);
    const reviewId = briefs.at(-1);
    const saved = reviewId ? readSavedResearchReview(path, reviewId) : undefined;
    if (reviewId && !saved) throw new RequestError("That saved review could not be found. Start a new chat.", 404);

    const userMessages = messages.filter(({ role }) => role === "user");
    const latestText = messageText(latest);
    const text = saved || userMessages.length === 1 ? latestText
      : userMessages.slice(0, -1).map(messageText).join("\n").slice(0, 16_000);
    const clarification = !saved && userMessages.length > 1 ? latestText || undefined : undefined;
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

    return createUIMessageStreamResponse({
      stream: createUIMessageStream<FounderChatMessage>({
        async execute({ writer }) {
          const data = await runProfileResearch(path, {
            ...intake, reviewId: researchReviewId(latest.id, intake), discussion,
          }, request.signal);
          writer.write({ type: "start" });
          writer.write({ type: "data-research", data });
          writer.write({ type: "finish", finishReason: "stop" });
        },
        onError(error) {
          if (error instanceof RequestError || error instanceof PersonResearchError) return error.message;
          return "The chat could not complete this turn. Try again.";
        },
      }),
    });
  } catch (error) {
    return failure(error, "The chat could not start. Check the local configuration and retry.");
  }
}
