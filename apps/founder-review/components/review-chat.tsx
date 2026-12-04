"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { ArrowUp, ChevronRight, History, LoaderCircle, Paperclip, Plus, Square, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { ResearchBrief } from "@/components/research-brief";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { FounderChatMessage, ResearchActivity } from "@/lib/chat";
import { MAX_INTRO_LENGTH, MAX_PDF_BYTES } from "@/lib/review";

function readAttachment(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, "data:application/pdf;base64,"));
    reader.onerror = () => reject(new Error("Could not read the PDF."));
    reader.readAsDataURL(file);
  });
}

const activityLabels: Record<ResearchActivity["tool"], string> = {
  crm_search_person: "Radar People lookup",
  web_search: "Web search",
  get_linkedin_profile: "LinkedIn profile lookup",
  exa_enrich_person: "Exa enrichment",
  crm_save_person: "Save Person",
  crm_save_founder_review: "Save founder brief",
};

function ResearchActivityDetails({ steps, busy }: { steps: ResearchActivity[]; busy: boolean }) {
  return (
    <details className="group -mt-2 w-fit max-w-full text-sm text-muted-foreground">
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 rounded-md px-1 hover:text-foreground focus-visible:outline-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 group-open:rotate-90" />
        Research activity
        {busy && <span role="status" className="inline-flex items-center gap-1.5">
          <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" /> Working…
        </span>}
      </summary>
      <ul className="ml-2.5 space-y-1.5 border-l border-border py-1 pl-3">
        {steps.map(({ id, tool, status, detail }) => (
          <li key={id}>
            <span className="font-medium text-foreground">{activityLabels[tool]}</span>
            {" · "}{detail ?? (status === "running" && busy ? "In progress" : status === "completed" ? "Completed" : "Didn’t finish")}
          </li>
        ))}
        {busy && !steps.some(({ status }) => status === "running") && <li>Preparing the response…</li>}
      </ul>
    </details>
  );
}

export function ReviewChat({ threadId, recent, initialMessages, initialDraft = "", allowPdf = true, person, reviewProfiles }: {
  threadId: string;
  recent: { id: string; title: string }[];
  initialMessages: FounderChatMessage[];
  initialDraft?: string;
  allowPdf?: boolean;
  person?: { id: string; name: string };
  reviewProfiles: Record<string, ReactNode>;
}) {
  const router = useRouter();
  const [transport] = useState(() => new DefaultChatTransport<FounderChatMessage>({
    prepareSendMessagesRequest: ({ id, messages, body }) => ({
      body: { threadId: id, personId: body?.personId, message: messages.at(-1), previousMessageId: messages.at(-2)?.id },
    }),
  }));
  const [activity, setActivity] = useState<ResearchActivity[]>([]);
  const { messages, sendMessage, regenerate, status, error, stop, clearError } = useChat<FounderChatMessage>({
    id: threadId, messages: initialMessages, transport,
    onData(part) {
      if (part.type === "data-activity") setActivity(part.data);
    },
  });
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

  function refreshHistory() {
    const url = new URL(window.location.href);
    if (url.pathname === "/chat" && url.searchParams.get("thread") === threadId) router.refresh();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || readingFile || (!text.trim() && !file && !initialPerson)) return;
    setFileError("");
    clearError();
    const url = new URL(window.location.href);
    url.searchParams.set("thread", threadId);
    window.history.replaceState(null, "", url);
    try {
      setReadingFile(Boolean(file));
      const files = file ? [{
        type: "file" as const, mediaType: "application/pdf", filename: file.name, url: await readAttachment(file),
      }] : undefined;
      const message = text.trim() || (initialPerson && !file ? `Review ${initialPerson.name}.` : "");
      setText("");
      clearAttachment();
      setActivity([]);
      await sendMessage({ text: message, files }, { body: { personId: person?.id } });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Could not send the message.");
    } finally {
      setReadingFile(false);
      refreshHistory();
    }
  }

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col px-4 sm:px-8 lg:px-12">
      <div className="flex shrink-0 items-center justify-end gap-3 border-b border-border py-3">
        <details className="relative">
          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-lg px-2.5 text-sm font-medium hover:bg-muted focus-visible:outline-2">
            <History aria-hidden="true" className="size-4" /> Chat history
          </summary>
          <nav aria-label="Chat history" className="absolute right-0 z-10 mt-2 max-h-72 w-56 overflow-auto rounded-xl border border-border bg-popover p-1.5 shadow-lg sm:w-72">
            {recent.length ? recent.map(({ id, title }) => (
              <Link key={id} href={`/chat?thread=${id}`} prefetch={false} aria-current={threadId === id ? "page" : undefined}
                onClick={(event) => { const menu = event.currentTarget.closest("details"); if (menu) menu.open = false; }}
                className="block break-words rounded-md px-2.5 py-2 text-sm hover:bg-muted aria-[current]:bg-muted"
              >{title}</Link>
            )) : <p className="px-2.5 py-2 text-sm text-muted-foreground">No saved chats yet.</p>}
          </nav>
        </details>
        <Button variant="outline" onClick={() => router.push(`/chat?thread=${crypto.randomUUID()}`)}><Plus /> New chat</Button>
      </div>
      <Conversation className="min-h-0">
        <ConversationContent className="gap-5 px-0">
          {messages.length === 0 && <p className="pt-5 text-sm text-muted-foreground">
            {person ? <>Researching <Link className="text-primary underline" href={`/people?person=${encodeURIComponent(person.id)}`}>{person.name}</Link>. Add context if you have it.</>
              : "Paste a public profile or intro, or upload a PDF deck to research a founder."}
          </p>}
          {messages.map((message, index) => {
            const replyActivity = messages[index + 1]?.parts.find((part) => part.type === "data-activity")?.data;
            const activeTurn = message === lastMessage && message.role === "user";
            const steps = activeTurn ? activity : replyActivity;
            return (
              <Fragment key={message.id}>
                <Message from={message.role} className={message.role === "assistant" ? "w-full max-w-none" : "ml-auto"}>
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
                        <section key={key} className="rounded-xl border border-border bg-background p-4 sm:p-6">
                          <Link href={result.personUrl} className="text-sm text-primary underline underline-offset-4">
                            {result.person.name} · Open saved review
                          </Link>
                          {reviewProfiles[result.reviewId] ?? (
                            <div className="mt-3">
                              <ResearchBrief brief={result.profile.researchBrief} sources={result.profile.sources} />
                            </div>
                          )}
                        </section>
                      );
                    })}
                  </MessageContent>
                </Message>
                {message.role === "user" && (steps?.length || (activeTurn && busy)) &&
                  <ResearchActivityDetails steps={steps ?? []} busy={activeTurn && busy} />}
              </Fragment>
            );
          })}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      {(error || fileError) && <p role="alert" className="mt-2 break-words rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{fileError || error?.message}</p>}
      {!busy && lastMessage?.role === "user" && (
        <Button variant="outline" className="mt-2 self-start" onClick={() => {
          clearError();
          setActivity([]);
          void regenerate({ messageId: lastMessage.id, body: { personId: person?.id } }).finally(refreshHistory);
        }}>Retry last message</Button>
      )}
      <form onSubmit={submit} className="my-3 shrink-0 rounded-2xl border border-border bg-card p-3 sm:my-5">
        <Textarea
          aria-label="Message"
          placeholder={hasReview ? "Ask about the review…" : "Write a message…"}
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
          {allowPdf && !hasReview && (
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
