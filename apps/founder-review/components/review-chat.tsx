"use client";

import { useChat } from "@ai-sdk/react";
import { ArrowUp, Paperclip, Square, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { ResearchBrief } from "@/components/research-brief";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { FounderChatMessage } from "@/lib/chat";
import { MAX_INTRO_LENGTH, MAX_PDF_BYTES } from "@/lib/review";

function readAttachment(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, "data:application/pdf;base64,"));
    reader.onerror = () => reject(new Error("Could not read the PDF."));
    reader.readAsDataURL(file);
  });
}

export function ReviewChat({ initialDraft = "", person }: {
  initialDraft?: string;
  person?: { id: string; name: string };
}) {
  const router = useRouter();
  const { messages, sendMessage, regenerate, status, error, stop, setMessages, clearError } = useChat<FounderChatMessage>();
  const [text, setText] = useState(initialDraft);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const hasReview = messages.some((message) => message.parts.some(
    (part) => part.type === "data-research" && part.data.kind === "brief",
  ));
  const initialPerson = messages.length === 0 ? person : undefined;
  const lastMessage = messages.at(-1);

  function clearAttachment() {
    setFile(null);
    if (picker.current) picker.current.value = "";
  }

  function newChat() {
    setMessages([]);
    clearError();
    setFileError("");
    setText("");
    clearAttachment();
    if (person || initialDraft) router.replace("/chat");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || readingFile || (!text.trim() && !file && !initialPerson)) return;
    setFileError("");
    clearError();
    try {
      setReadingFile(Boolean(file));
      const files = file ? [{
        type: "file" as const, mediaType: "application/pdf", filename: file.name, url: await readAttachment(file),
      }] : undefined;
      const message = text.trim() || (initialPerson && !file ? `Review ${initialPerson.name}.` : "");
      setText("");
      clearAttachment();
      await sendMessage({ text: message, files }, { body: { personId: person?.id } });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Could not send the message.");
    } finally {
      setReadingFile(false);
    }
  }

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col px-4 sm:px-8 lg:px-12">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border py-4">
        <h1 className="font-heading text-3xl tracking-tight sm:text-4xl">Founder review</h1>
        {messages.length > 0 && <Button disabled={busy || readingFile} variant="outline" onClick={newChat}>New chat</Button>}
      </div>
      <Conversation className="min-h-0">
        <ConversationContent className="gap-5 px-0">
          {messages.length === 0 && <p className="pt-5 text-sm text-muted-foreground">
            {person ? <>Researching <Link className="text-primary underline" href={`/people?person=${encodeURIComponent(person.id)}`}>{person.name}</Link>. Add context if you have it.</>
              : "Paste a public profile or intro, or upload a PDF deck to research a founder."}
          </p>}
          {messages.map((message) => (
            <Message from={message.role} key={message.id} className={message.role === "assistant" ? "w-full max-w-none" : "ml-auto"}>
              <MessageContent className="w-full space-y-3">
                {message.parts.map((part, index) => {
                  const key = `${message.id}-${index}`;
                  if (part.type === "text") return <p key={key} className="whitespace-pre-wrap break-words">{part.text}</p>;
                  if (part.type === "file") return <p key={key} className="flex items-center gap-2 break-all text-sm"><Paperclip className="size-4 shrink-0" />{part.filename || "Pitch deck"}</p>;
                  if (part.type !== "data-research") return null;
                  const result = part.data;
                  if (result.kind === "clarification") return <p key={key}>{result.question}</p>;
                  if (result.kind === "answer") return <MessageResponse key={key}>{result.reply}</MessageResponse>;
                  return result.profile.researchBrief && (
                    <section key={key} className="space-y-4">
                      <Link href={result.personUrl} className="text-sm text-primary underline underline-offset-4">
                        {result.person.name} · Open saved review
                      </Link>
                      <ResearchBrief brief={result.profile.researchBrief} sources={result.profile.sources} />
                    </section>
                  );
                })}
              </MessageContent>
            </Message>
          ))}
          {busy && <p role="status" className="text-sm text-muted-foreground">{hasReview ? "Working on it…" : "Checking Radar and researching public evidence…"}</p>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      {(error || fileError) && <p role="alert" className="mt-2 break-words rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{fileError || error?.message}</p>}
      {!busy && lastMessage?.role === "user" && (
        <Button variant="outline" className="mt-2 self-start" onClick={() => {
          clearError();
          void regenerate({ messageId: lastMessage.id, body: { personId: person?.id } });
        }}>Retry last message</Button>
      )}
      <form onSubmit={submit} className="my-3 shrink-0 rounded-2xl border border-border bg-card p-3 sm:my-5">
        <Textarea
          aria-label="Message"
          placeholder={hasReview ? "Ask about the review…" : "Message Founder Review…"}
          rows={2}
          value={text}
          maxLength={MAX_INTRO_LENGTH}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!event.repeat && !busy && !readingFile) event.currentTarget.form?.requestSubmit();
          }}
          className="resize-none border-0 shadow-none"
        />
        <div className="mt-2 flex items-center gap-2">
          {!hasReview && (
            <>
              <input ref={picker} type="file" accept=".pdf,application/pdf" className="hidden" onChange={(event) => {
                const chosen = event.target.files?.[0];
                if (!chosen) return;
                if (!chosen.name.toLowerCase().endsWith(".pdf") || chosen.size > MAX_PDF_BYTES || !chosen.size) {
                  setFileError("Choose a PDF of up to 4 MB.");
                  clearAttachment();
                  return;
                }
                setFileError("");
                setFile(chosen);
              }} />
              <Button type="button" variant="outline" onClick={() => picker.current?.click()} disabled={busy || readingFile}><Paperclip /> Upload PDF</Button>
              {file && <Button type="button" variant="ghost" className="min-w-0 max-w-56" aria-label={`Remove ${file.name}`} disabled={readingFile} onClick={clearAttachment}><span className="truncate">{file.name}</span><X /></Button>}
            </>
          )}
          {busy
            ? <Button type="button" className="ml-auto" variant="outline" aria-label="Stop response" onClick={() => void stop()}><Square /> Stop</Button>
            : <Button type="submit" className="ml-auto" disabled={readingFile || (!file && !text.trim() && !initialPerson)}>
              {hasReview ? "Send" : "Research and save"} <ArrowUp />
            </Button>}
        </div>
      </form>
    </div>
  );
}
