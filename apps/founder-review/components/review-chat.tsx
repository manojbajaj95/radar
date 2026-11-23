"use client";

import { useChat } from "@ai-sdk/react";
import { scoutSignal, type ScoutCandidate } from "@boldcap/scout";
import { ArrowUp, Paperclip, Square, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { getStatusBadge } from "@/components/ai-elements/tool";
import { Assessment, Target } from "@/components/assessment";
import { Scout } from "@/components/scout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { FounderChatMessage } from "@/lib/chat";
import { MAX_INTRO_LENGTH, MAX_PDF_BYTES, type AssessmentView, type SaveResult } from "@/lib/review";

const primary = "bg-[#2e4836] text-white hover:bg-[#24392b]";

function readAttachment(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, "data:application/pdf;base64,"));
    reader.onerror = () => reject(new Error("Could not read the PDF."));
    reader.readAsDataURL(file);
  });
}

function Approval({ result, sourcePrefix }: { result: AssessmentView; sourcePrefix: string }) {
  const saving = useRef(false);
  const [attempted, setAttempted] = useState(false);
  const [approval, setApproval] = useState<SaveResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function apply(event: FormEvent) {
    event.preventDefault();
    if (!result.token || saving.current) return;
    saving.current = true;
    setError("");
    setPending(true);
    setAttempted(true);
    try {
      const response = await fetch("/api/crm/founders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: result.token }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Twenty could not save this review.");
      setApproval(data);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Twenty could not finish saving. Retry the same approval.");
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  if (!result.preview || !result.token) return null;
  if (approval) return (
    <Card className="rounded-2xl bg-[#eef3eb]">
      <CardHeader><CardTitle>Added to Twenty</CardTitle><CardDescription>Founder review saved</CardDescription></CardHeader>
      <CardContent className="flex flex-wrap gap-4 text-sm font-medium underline underline-offset-4">
        <a href={approval.personUrl} target="_blank" rel="noreferrer">Open Person</a>
        {approval.companyUrl && <a href={approval.companyUrl} target="_blank" rel="noreferrer">Open Company</a>}
        <a href={approval.noteUrl} target="_blank" rel="noreferrer">Open assessment Note</a>
      </CardContent>
    </Card>
  );

  return (
    <Card className="rounded-2xl bg-white">
      <CardHeader><CardTitle>Proposed CRM changes</CardTitle><CardDescription>Review the records and approve the linked assessment note.</CardDescription></CardHeader>
      <CardContent>
        <ul className="space-y-2">
          <Target label="Person" target={result.preview.person} sourcePrefix={sourcePrefix} />
          {result.preview.company && <Target label="Company" target={result.preview.company} sourcePrefix={sourcePrefix} />}
        </ul>
        <form className="mt-4" onSubmit={apply}>
          <Button type="submit" className={primary} disabled={pending}>
            {pending ? "Adding to CRM…" : attempted ? "Retry Add to CRM" : "Add to CRM"}
          </Button>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
      </CardContent>
    </Card>
  );
}

export function ReviewChat() {
  const { messages, sendMessage, status, error, stop, setMessages, clearError } = useChat<FounderChatMessage>();
  const [text, setText] = useState("");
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
    <main className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col px-4 sm:px-7">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#e2e5dc] py-4">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Founder review</h1>
        {messages.length > 0 && <Button disabled={busy || readingFile} variant="outline" onClick={() => { setMessages([]); clearError(); setFileError(""); setText(""); clearAttachment(); }}>New chat</Button>}
      </div>
      <Conversation className="min-h-0">
        <ConversationContent className="gap-5 px-0">
          <div hidden={messages.length > 0}>
            <Scout disabled={busy || readingFile} onReview={reviewCandidate} />
          </div>
          {messages.length === 0 && <p className="pt-5 text-sm text-[#53614f]">Paste an intro or public profile, or upload a PDF deck to research a founder.</p>}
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
                    return detail ? <p key={part.toolCallId} className="text-sm text-[#53614f]">{detail}</p> : null;
                  }
                  if (part.type === "tool-lookupTwenty") {
                    const output = part.state === "output-available" ? part.output : undefined;
                    const detail = part.state === "output-error" ? part.errorText :
                      !output ? "Looking for matching records." :
                      "error" in output ? output.error :
                      output.ambiguous ? "Multiple records matched." :
                      [output.person?.name, output.company?.name].filter(Boolean).join(" · ") || "No matching records found.";
                    return (
                      <div key={part.toolCallId} className="rounded-md border bg-white">
                        <div className="flex items-center justify-between gap-2 p-3 text-sm font-medium">Look up Twenty records {getStatusBadge(output && "error" in output ? "output-error" : part.state)}</div>
                        <p className="px-3 pb-3 text-sm text-[#53614f]">{detail}</p>
                      </div>
                    );
                  }
                  if (part.type !== "tool-prepareCrmProposal" && part.type !== "tool-researchFounder") return null;
                  const output = part.state === "output-available" ? part.output : undefined;
                  const assessment = output && "assessment" in output ? output.assessment : undefined;
                  const profile = assessment && ("profile" in assessment ? assessment.profile : assessment);
                  const hasSeparateProfile = message.parts.some((entry) => entry.type === "tool-showFounderProfile" &&
                    entry.state === "output-available" && Boolean(entry.output.profile));
                  const sourcePrefix = hasSeparateProfile ? message.id : key;
                  const detail = part.state === "output-error" ? part.errorText :
                    output && "error" in output ? output.error :
                    assessment?.preview ? "Ready for approval." :
                    assessment ? "No CRM changes proposed." : "Preparing proposed changes…";
                  return (
                    <div key={part.toolCallId} className="space-y-3">
                      <div className="rounded-md border bg-white">
                        <div className="flex items-center justify-between gap-2 p-3 text-sm font-medium">Prepare CRM proposal {getStatusBadge(output && "error" in output ? "output-error" : part.state)}</div>
                        <p className="px-3 pb-3 text-sm text-[#53614f]">{detail}</p>
                      </div>
                      {profile && !hasSeparateProfile && <Assessment result={profile} sourcePrefix={sourcePrefix} />}
                      {assessment && "profile" in assessment && "personalDetails" in assessment.profile && <Approval result={assessment} sourcePrefix={sourcePrefix} />}
                    </div>
                  );
                })}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" && <p role="status" className="text-sm text-[#53614f]">Working on it…</p>}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
      {(error || fileError) && <p role="alert" className="mt-2 break-words rounded-lg bg-red-50 p-2 text-sm text-red-800">{fileError || error?.message}</p>}
      <form onSubmit={submit} className="my-3 shrink-0 rounded-2xl border border-[#dfe4db] bg-white p-3 sm:my-5">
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
            ? <Button type="button" className="ml-auto" variant="outline" aria-label="Stop" onClick={() => void stop()}><Square /> Stop</Button>
            : <Button type="submit" className={`ml-auto ${primary}`} disabled={readingFile || (!file && !text.trim())}>Send <ArrowUp /></Button>}
        </div>
      </form>
    </main>
  );
}
