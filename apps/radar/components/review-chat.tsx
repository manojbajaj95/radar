"use client";

import { useChat } from "@ai-sdk/react";
import type { PersonProfile } from "@boldcap/ingestion/people";
import { DefaultChatTransport } from "ai";
import { ArrowUp, ChevronRight, History, LoaderCircle, PanelRight, PanelRightClose, Paperclip, Plus, Square, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, isValidElement, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { defaultComponents } from "streamdown";

import { Conversation, ConversationContent, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import { PersonProfileDetails } from "@/components/person-profile-details";
import { ResearchBrief } from "@/components/research-brief";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { FounderChatMessage, ResearchActivity } from "@/lib/chat";
import { MAX_INTRO_LENGTH, MAX_PDF_BYTES } from "@/lib/review";
import { cn } from "@/lib/utils";

function readAttachment(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, "data:application/pdf;base64,"));
    reader.onerror = () => reject(new Error("Could not read the PDF."));
    reader.readAsDataURL(file);
  });
}

type LinkedPersonTarget = {
  personId: string;
  reviewId?: string;
  href: string;
  label?: string;
};

type LinkedProfileState =
  | { status: "loading"; key: string }
  | { status: "ready"; key: string; profile: PersonProfile }
  | { status: "error"; key: string; message: string };

function linkedPersonKey(target: Pick<LinkedPersonTarget, "personId" | "reviewId">) {
  return `${target.personId}:${target.reviewId ?? ""}`;
}

function parseRadarPersonLink(href?: string): Omit<LinkedPersonTarget, "label"> | null {
  if (!href) return null;
  const isRelative = href.startsWith("/") && !href.startsWith("//");
  if (!isRelative && typeof window === "undefined") return null;
  try {
    const base = typeof window !== "undefined" ? window.location.origin : "http://radar.local";
    const url = new URL(href, base);
    if (!isRelative && url.origin !== base) return null;
    const pathname = url.pathname.replace(/\/+$/, "");
    if (pathname !== "/people" && pathname !== "/founders") return null;
    const personId = url.searchParams.get("person")?.trim();
    if (!personId || personId.length > 140) return null;
    const reviewId = url.hash.match(/^#review-([0-9a-f-]{36})$/i)?.[1];
    return {
      personId,
      reviewId,
      href: `${pathname}?person=${encodeURIComponent(personId)}${reviewId ? `#review-${reviewId}` : ""}`,
    };
  } catch {
    return null;
  }
}

function linkLabel(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(linkLabel).join("");
  if (isValidElement<{ children?: ReactNode }>(children)) return linkLabel(children.props.children);
  return "";
}

const activityLabels: Record<ResearchActivity["tool"], string> = {
  crm_search_person: "Radar People lookup",
  public_people_search: "Public People Search",
  web_search: "Web search",
  exa_deep_research: "Exa deep research",
  get_linkedin_profile: "LinkedIn profile lookup",
  exa_enrich_person: "Exa enrichment",
  crm_save_person: "Save Person",
  crm_save_founder_review: "Save founder brief",
};

function ResearchActivityDetails({ steps, busy }: { steps: ResearchActivity[]; busy: boolean }) {
  return (
    <details className="group -mt-2 w-fit max-w-full text-sm text-muted-foreground">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 rounded-md px-2 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 group-open:rotate-90" />
        Tool activity
        {busy && <span role="status" className="inline-flex items-center gap-1.5">
          <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" /> Working…
        </span>}
      </summary>
      <ul className="ml-4 space-y-2 border-l border-border py-1 pl-3 [overflow-wrap:anywhere]">
        {steps.map(({ id, tool, status, detail, results }) => (
          <li key={id}>
            <span className="font-medium text-foreground">{activityLabels[tool]}</span>
            {" · "}{detail ?? (status === "running" && busy ? "In progress" : status === "completed" ? "Completed" : "Didn’t finish")}
            {results?.length ? (
              <ul className="mt-2 space-y-2">
                {results.map(({ title, url, excerpt }, index) => (
                  <li key={index}>
                    <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">{title}</a>
                    {excerpt && <p className="mt-0.5">{excerpt}</p>}
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
        {busy && !steps.some(({ status }) => status === "running") && <li>Preparing the response…</li>}
      </ul>
    </details>
  );
}

export function ReviewChat({ threadId, recent, initialMessages, initialDraft = "", person, personProfile, reviewProfiles }: {
  threadId: string;
  recent: { id: string; title: string }[];
  initialMessages: FounderChatMessage[];
  initialDraft?: string;
  person?: { id: string; name: string };
  personProfile: ReactNode;
  reviewProfiles: Record<string, ReactNode>;
}) {
  const router = useRouter();
  const [transport] = useState(() => new DefaultChatTransport<FounderChatMessage>({
    prepareSendMessagesRequest: ({ id, messages, body }) => ({
      body: { threadId: id, personId: body?.personId, message: messages.at(-1), previousMessageId: messages.at(-2)?.id },
    }),
  }));
  const { messages, setMessages, sendMessage, regenerate, status, error, stop, clearError } = useChat<FounderChatMessage>({
    id: threadId, messages: initialMessages, transport,
    onFinish({ isAbort, isError, message }) {
      if (isAbort || isError) setMessages((current) => current.filter((item) => item.id !== message.id || item.role === "user"));
    },
  });
  const [text, setText] = useState(initialDraft);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [readingFile, setReadingFile] = useState(false);
  const [profileCollapsed, setProfileCollapsed] = useState(false);
  const [selectedReviewId, setSelectedReviewId] = useState<string>();
  const [linkedPerson, setLinkedPerson] = useState<LinkedPersonTarget | null>(null);
  const [linkedProfile, setLinkedProfile] = useState<LinkedProfileState | null>(null);
  const profileToggle = useRef<HTMLButtonElement>(null);
  const personSheet = useRef<HTMLElement>(null);
  const personFetch = useRef<AbortController | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const briefs = messages.flatMap(({ parts }) => parts.flatMap((part) =>
    part.type === "data-research" && part.data.kind === "brief" ? [part.data] : [],
  ));
  const selectedBrief = linkedPerson ? undefined : (briefs.find(({ reviewId }) => reviewId === selectedReviewId) ?? briefs.at(-1));
  const activeLinkedKey = linkedPerson ? linkedPersonKey(linkedPerson) : null;
  const activeLinkedProfile = activeLinkedKey && linkedProfile?.key === activeLinkedKey ? linkedProfile : null;
  const selectedPerson = linkedPerson
    ? activeLinkedProfile?.status === "ready"
      ? { id: activeLinkedProfile.profile.id, name: activeLinkedProfile.profile.name }
      : { id: linkedPerson.personId, name: linkedPerson.label || "Person" }
    : selectedBrief?.person ?? person;
  const profileOpen = Boolean(selectedPerson) && !profileCollapsed;
  const lastMessage = messages.at(-1);

  useEffect(() => () => personFetch.current?.abort(), []);

  const openLinkedPerson = useCallback((target: LinkedPersonTarget) => {
    const key = linkedPersonKey(target);
    setLinkedPerson(target);
    setProfileCollapsed(false);
    personSheet.current?.scrollTo({ top: 0 });
    personFetch.current?.abort();
    const controller = new AbortController();
    personFetch.current = controller;
    setLinkedProfile((current) => current?.status === "ready" && current.key === key ? current : { status: "loading", key });
    const params = target.reviewId ? `?review=${encodeURIComponent(target.reviewId)}` : "";
    void fetch(`/api/people/${encodeURIComponent(target.personId)}${params}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json().catch(() => null) as { profile?: PersonProfile; error?: string } | null;
        if (!response.ok || !result?.profile) {
          throw new Error(result?.error || "Could not load this person profile.");
        }
        if (controller.signal.aborted) return;
        setLinkedProfile({ status: "ready", key, profile: result.profile });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLinkedProfile({
          status: "error",
          key,
          message: error instanceof Error ? error.message : "Could not load this person profile.",
        });
      });
  }, []);

  const markdownComponents = useMemo(() => ({
    a: ({ href, children, className, node, onClick, ...props }: ComponentProps<typeof defaultComponents.a>) => {
      const target = parseRadarPersonLink(href);
      if (!target) {
        return <defaultComponents.a href={href} className={className} node={node} onClick={onClick} {...props}>{children}</defaultComponents.a>;
      }
      return (
        <a
          {...props}
          href={target.href}
          aria-controls="chat-person-sheet"
          className={cn(
            "wrap-anywhere font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring",
            className,
          )}
          onClick={(event) => {
            onClick?.(event);
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            const label = linkLabel(children).trim() || undefined;
            openLinkedPerson({ ...target, label });
          }}
        >
          {children}
        </a>
      );
    },
  }), [openLinkedPerson]);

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
    if (busy || readingFile || (!text.trim() && !file)) return;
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
      const message = text.trim();
      setText("");
      clearAttachment();
      await sendMessage({ text: message, files }, { body: { personId: person?.id } });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : "Could not send the message.");
    } finally {
      setReadingFile(false);
      refreshHistory();
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col-reverse lg:flex-row">
      <div className="mx-auto flex min-h-0 min-w-0 w-full max-w-5xl flex-1 flex-col px-4 sm:px-6 xl:px-10">
        <div className="relative flex shrink-0 flex-wrap items-center gap-x-2 border-b border-border py-2">
          <h1 className="mr-auto font-heading text-2xl tracking-tight">Chat</h1>
          {selectedPerson && (
            <Button ref={profileToggle} type="button" variant="outline" title="Profile" className="h-11 max-[380px]:size-11 max-[380px]:px-0" aria-controls="chat-person-sheet" aria-expanded={profileOpen}
              onClick={() => setProfileCollapsed(!profileCollapsed)}>
              <PanelRight aria-hidden="true" /> <span className="max-[380px]:sr-only">Profile</span>
            </Button>
          )}
          <details onKeyDown={(event) => {
            if (event.key !== "Escape" || !event.currentTarget.open) return;
            event.currentTarget.open = false;
            event.currentTarget.querySelector("summary")?.focus();
          }}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg px-1.5 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring sm:gap-2 sm:px-2.5 [&::-webkit-details-marker]:hidden">
              <History aria-hidden="true" className="size-4" /> History
            </summary>
            <nav aria-label="Chat history" className="absolute top-full right-0 z-10 mt-1 max-h-[min(18rem,40dvh)] w-72 max-w-full overflow-auto overscroll-contain rounded-xl border border-border bg-popover p-1.5 shadow-lg">
              {recent.length ? recent.map(({ id, title }) => (
                <Link key={id} href={`/chat?thread=${id}`} prefetch={false} aria-current={threadId === id ? "page" : undefined}
                  onClick={(event) => { const menu = event.currentTarget.closest("details"); if (menu) menu.open = false; }}
                  className="flex min-h-11 items-center rounded-md px-2.5 py-2 text-sm [overflow-wrap:anywhere] hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current]:bg-accent aria-[current]:text-primary"
                >{title}</Link>
              )) : <p className="px-2.5 py-2 text-sm text-muted-foreground">No saved chats yet.</p>}
            </nav>
          </details>
          <Button variant="outline" className="h-11" onClick={() => router.push(`/chat?thread=${crypto.randomUUID()}`)}><Plus aria-hidden="true" /> New chat</Button>
        </div>
        <Conversation aria-label="Conversation" className="min-h-0">
          <ConversationContent className="gap-5 px-0 py-5 sm:py-7">
            {messages.length === 0 && <p className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">
              {person ? <>Ask about {person.name} or start with another question.</>
                : "Ask a question, find people, or request research."}
            </p>}
            {messages.map((message) => {
              const steps = message.parts.find((part) => part.type === "data-activity")?.data;
              const activeTurn = message === lastMessage && busy;
              return (
                <Fragment key={message.id}>
                  {steps?.length ? <ResearchActivityDetails steps={steps} busy={activeTurn} /> : null}
                  <Message from={message.role} className={message.role === "assistant" ? "w-full max-w-[75ch]" : "ml-auto max-w-[min(90%,65ch)]"}>
                    <MessageContent className="w-full gap-3 leading-relaxed [overflow-wrap:anywhere]">
                      <span className="sr-only">{message.role === "user" ? "You" : "Radar"}</span>
                      {message.parts.map((part, index) => {
                        const key = `${message.id}-${index}`;
                        if (part.type === "text" && message.role === "assistant") {
                          return <MessageResponse key={key} components={markdownComponents}>{part.text}</MessageResponse>;
                        }
                        if (part.type === "text") return <p key={key} className="whitespace-pre-wrap break-words">{part.text}</p>;
                        if (part.type === "file") return (
                          <p key={key} className="flex min-w-0 items-center gap-2 text-sm">
                            <Paperclip aria-hidden="true" className="size-4 shrink-0" />
                            <span className="min-w-0 truncate" title={part.filename}>{part.filename || "Pitch deck"}</span>
                          </p>
                        );
                        if (part.type !== "data-research") return null;
                        const result = part.data;
                        if (result.kind === "clarification") return <p key={key}>{result.question}</p>;
                        if (result.kind === "answer") {
                          return <MessageResponse key={key} components={markdownComponents}>{result.reply}</MessageResponse>;
                        }
                        return (
                          <Button key={key} type="button" variant="outline" aria-controls="chat-person-sheet"
                            className="h-auto min-h-11 max-w-full whitespace-normal py-2 text-left"
                            aria-expanded={profileOpen && selectedBrief?.reviewId === result.reviewId}
                            onClick={() => {
                              personFetch.current?.abort();
                              setLinkedPerson(null);
                              setSelectedReviewId(result.reviewId);
                              setProfileCollapsed(false);
                            }}>
                            <PanelRight aria-hidden="true" className="shrink-0" />
                            <span className="min-w-0 break-words">View saved review for {result.person.name}</span>
                          </Button>
                        );
                      })}
                    </MessageContent>
                  </Message>
                  {activeTurn && !steps?.length && message.role === "user" && (
                    <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Working…
                    </span>
                  )}
                </Fragment>
              );
            })}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>
        {(error || fileError) && <p role="alert" className="mt-2 break-words rounded-lg bg-destructive/10 p-2 text-sm text-destructive">{fileError || error?.message}</p>}
        {!busy && lastMessage?.role === "user" && (
          <Button variant="outline" className="mt-2 min-h-11 self-start" onClick={() => {
            clearError();
            void regenerate({ messageId: lastMessage.id, body: { personId: person?.id } }).finally(refreshHistory);
          }}>Retry last message</Button>
        )}
        <form onSubmit={submit} className="my-3 shrink-0 rounded-2xl border border-border bg-card p-2 sm:my-5 sm:p-3">
          <Textarea
            aria-label="Message"
            placeholder="Write a message…"
            rows={2}
            value={text}
            maxLength={MAX_INTRO_LENGTH}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (!event.repeat && !busy && !readingFile) event.currentTarget.form?.requestSubmit();
            }}
            className="resize-none border-0 text-base shadow-none sm:text-sm"
          />
          {file && (
            <div className="mt-2 flex min-w-0 items-center gap-2 rounded-lg border border-border pl-2.5">
              <Paperclip aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm" title={file.name}>{file.name}</span>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Remove ${file.name}`} disabled={readingFile} onClick={clearAttachment}><X aria-hidden="true" /></Button>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-1.5 sm:gap-x-2">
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
            <Button type="button" variant="ghost" className="h-11 px-1.5 sm:px-2.5" onClick={() => picker.current?.click()} disabled={busy || readingFile}><Paperclip aria-hidden="true" /> {file ? "Replace PDF" : "Upload PDF"}</Button>
            {busy
              ? <Button type="button" className="ml-auto h-11" variant="outline" aria-label="Stop response" onClick={() => void stop()}><Square aria-hidden="true" /> Stop</Button>
              : <Button type="submit" className="ml-auto h-11 max-w-full px-2 whitespace-normal sm:px-2.5" disabled={readingFile || (!file && !text.trim())}>
                {readingFile ? "Reading PDF…" : "Send"} <ArrowUp aria-hidden="true" />
              </Button>}
          </div>
        </form>
      </div>
      {selectedPerson && (
        <aside ref={personSheet} id="chat-person-sheet" aria-labelledby="chat-person-name" hidden={!profileOpen}
          className="max-h-[32%] shrink-0 overflow-y-auto overscroll-contain border-b border-border bg-popover lg:h-full lg:max-h-none lg:w-[clamp(19rem,39%,32rem)] lg:border-b-0 lg:border-l">
          <div className="sticky top-0 z-10 flex items-start justify-between gap-2 border-b border-border bg-popover px-4 py-3 sm:px-5">
            <h2 id="chat-person-name" className="min-w-0 self-center break-words font-heading text-2xl">{selectedPerson.name}</h2>
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="Collapse profile" onClick={() => {
              setProfileCollapsed(true);
              profileToggle.current?.focus();
            }}>
              <PanelRightClose aria-hidden="true" />
            </Button>
          </div>
          <div className="px-4 py-4 sm:px-5">
            <Link href={linkedPerson
              ? `/people?person=${encodeURIComponent(selectedPerson.id)}${linkedPerson.reviewId ? `#review-${linkedPerson.reviewId}` : ""}`
              : selectedBrief?.personUrl ?? `/people?person=${encodeURIComponent(selectedPerson.id)}`}
              className="text-sm text-primary underline underline-offset-4">
              Open in People
            </Link>
            {linkedPerson ? (
              activeLinkedProfile?.status === "ready" ? (
                <PersonProfileDetails profile={activeLinkedProfile.profile} inChat />
              ) : activeLinkedProfile?.status === "error" ? (
                <div className="mt-4 space-y-3">
                  <p role="alert" className="text-sm text-muted-foreground">{activeLinkedProfile.message}</p>
                  <Button type="button" variant="outline" className="min-h-11" onClick={() => openLinkedPerson(linkedPerson)}>
                    Try again
                  </Button>
                </div>
              ) : (
                <p role="status" className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> Loading profile…
                </p>
              )
            ) : selectedBrief ? reviewProfiles[selectedBrief.reviewId] ?? (
              selectedBrief.profile.researchBrief && (
                <div className="mt-3">
                  <ResearchBrief brief={selectedBrief.profile.researchBrief} sources={selectedBrief.profile.sources} />
                </div>
              )
            ) : personProfile}
          </div>
        </aside>
      )}
    </div>
  );
}
