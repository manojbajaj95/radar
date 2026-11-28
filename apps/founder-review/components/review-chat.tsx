"use client";

import { useChat } from "@ai-sdk/react";
import { scoutSignal, type ScoutCandidate } from "@boldcap/scout";
import { ArrowUp, Paperclip, Square, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { getStatusBadge } from "@/components/ai-elements/tool";
import { Assessment } from "@/components/assessment";
import { Scout } from "@/components/scout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { FounderChatMessage } from "@/lib/chat";
import { MAX_INTRO_LENGTH, MAX_PDF_BYTES, type RadarReviewProposal } from "@/lib/review";

function readAttachment(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, "data:application/pdf;base64,"));
    reader.onerror = () => reject(new Error("Could not read the PDF."));
    reader.readAsDataURL(file);
  });
}

function Approval({ proposal }: { proposal: RadarReviewProposal }) {
  const saving = useRef(false);
  const [personUrl, setPersonUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function apply(event: FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: proposal.token }),
      });
      const data: { personUrl?: string; error?: string } = await response.json();
      if (!response.ok || !data.personUrl) throw new Error(data.error ?? "Radar could not save this review.");
      setPersonUrl(data.personUrl);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Radar could not save the review. Try again.");
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-lg">{personUrl ? "Review saved" : "Save to Radar"}</CardTitle></CardHeader>
      <CardContent>
        {personUrl ? (
          <Link href={personUrl} className="text-sm text-primary underline underline-offset-4">Open {proposal.target.name}</Link>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {proposal.target.create
                ? `Create a Person for ${proposal.target.name} and attach this cited review.`
                : `Attach this cited review to ${proposal.target.name}.`}
            </p>
            <form className="mt-4" onSubmit={apply}>
              <Button type="submit" className="min-h-11" disabled={pending}>{pending ? "Saving…" : "Save review"}</Button>
            </form>
          </>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

export function ReviewChat({ initialDraft = "" }: { initialDraft?: string }) {
  const { messages, sendMessage, status, error, stop, setMessages, clearError } = useChat<FounderChatMessage>();
  const [text, setText] = useState(initialDraft);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const busy = status === "submitted" || status === "streaming";

  function clearAttachment() {
    setFile(null);
    if (picker.current) picker.current.value = "";
  }

  function reviewCandidate(candidate: ScoutCandidate) {
    if (busy || readingFile || messages.length) return;
    clearError();
    setFileError("");
    void sendMessage({ parts: [{ type: "data-scout", data: candidate }] });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || readingFile || (!text.trim() && !file)) return;
    setFileError("");
    clearError();
    try {
      setReadingFile(Boolean(file));
      const files = file ? [{ type: "file" as const, mediaType: "application/pdf", filename: file.name, url: await readAttachment(file) }] : undefined;
      const message = text.trim();
      setText("");
      clearAttachment();
      await sendMessage({ text: message, files });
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
        {messages.length > 0 && <Button disabled={busy || readingFile} variant="outline" onClick={() => { setMessages([]); clearError(); setFileError(""); setText(""); clearAttachment(); }}>New chat</Button>}
      </div>
      <Conversation className="min-h-0">
        <ConversationContent className="gap-5 px-0">
          <div hidden={messages.length > 0}>
            <Scout disabled={busy || readingFile} onReview={reviewCandidate} />
          </div>
          {messages.length === 0 && <p className="pt-5 text-sm text-muted-foreground">Paste an intro or public profile, or upload a PDF deck to research a founder.</p>}
          {messages.map((message) => (
            <Message from={message.role} key={message.id} className={message.role === "assistant" ? "w-full max-w-none" : "ml-auto"}>
              <MessageContent className="w-full space-y-3">
                {message.parts.map((part, index) => {
                  const key = `${message.id}-${index}`;
                  if (part.type === "data-scout") return <p key={key}>{scoutSignal(part.data)}</p>;
                  if (part.type === "text") return message.role === "assistant"
                    ? <MessageResponse key={key}>{part.text}</MessageResponse>
                    : <p key={key} className="whitespace-pre-wrap break-words">{part.text}</p>;
                  if (part.type === "file") return <p key={key} className="flex items-center gap-2 break-all text-sm"><Paperclip className="size-4 shrink-0" />{part.filename || "Pitch deck"}</p>;
                  if (part.type === "tool-showFounderProfile") {
                    const output = part.state === "output-available" ? part.output : undefined;
                    if (output && "profile" in output && output.profile) {
                      return <Assessment key={part.toolCallId} result={output.profile} sourcePrefix={message.id} />;
                    }
                    const detail = part.state === "output-error" ? part.errorText : output?.error;
                    return detail ? <p key={part.toolCallId} className="text-sm text-muted-foreground">{detail}</p> : null;
                  }
                  if (part.type === "tool-searchWeb") {
                    const output = part.state === "output-available" ? part.output : undefined;
                    const detail = part.state === "output-error" ? part.errorText
                      : output && "error" in output ? output.error
                        : output ? `Found ${output.sources.length} sources` : "Searching public sources…";
                    return <p key={key} className="text-sm text-muted-foreground">{detail}</p>;
                  }
                  if (part.type === "tool-lookupRadarPerson") {
                    const output = part.state === "output-available" ? part.output : undefined;
                    const match = output && "match" in output ? output.match : undefined;
                    const lookupError = output && "error" in output ? output.error : undefined;
                    const detail = part.state === "output-error" ? part.errorText : lookupError ??
                      (match?.kind === "matched" ? `Matched ${match.person.name}`
                        : match?.kind === "conflict" ? "Profile identifiers match different people."
                        : match?.kind === "name-only" ? "The name matches an existing Person. Verify a public profile to resolve it."
                        : match?.kind === "new" ? "No existing Person matched." : "Checking SQLite…");
                    return (
                      <div key={key} className="rounded-lg border bg-card p-3 text-sm">
                        <div className="flex items-center justify-between gap-2 font-medium">Check Radar People {getStatusBadge(lookupError ? "output-error" : part.state)}</div>
                        <p className="mt-1 text-muted-foreground">{detail}</p>
                      </div>
                    );
                  }
                  if (part.type === "tool-prepareRadarReview") {
                    const output = part.state === "output-available" ? part.output : undefined;
                    if (output && "proposal" in output) return <Approval key={part.toolCallId} proposal={output.proposal} />;
                    const detail = part.state === "output-error" ? part.errorText : output?.error ?? "Preparing review for approval…";
                    return <p key={key} className="text-sm text-muted-foreground">{detail}</p>;
                  }
                  if (part.type === "tool-researchFounder" && part.state === "output-available" && part.output.assessment) {
                    return <Assessment key={key} result={part.output.assessment} sourcePrefix={key} />;
                  }
                  return null;
                })}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" && <p role="status" className="text-sm text-muted-foreground">Working on it…</p>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      {(error || fileError) && <p role="alert" className="mt-2 break-words rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{fileError || error?.message}</p>}
      <form onSubmit={submit} className="my-3 shrink-0 rounded-2xl border border-border bg-card p-3 sm:my-5">
        <Textarea
          aria-label="Message"
          placeholder="Message Founder Review…"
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
          {busy
            ? <Button type="button" className="ml-auto" variant="outline" aria-label="Stop response" onClick={() => void stop()}><Square /> Stop</Button>
            : <Button type="submit" className="ml-auto" disabled={readingFile || (!file && !text.trim())}>Send <ArrowUp /></Button>}
        </div>
      </form>
    </div>
  );
}
