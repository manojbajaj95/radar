"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { peopleQueryLimit, publicPeopleHref, researchPublicPersonHref, type PeopleSearchResponse } from "@/lib/people-search";

type SearchResult = PeopleSearchResponse & { query: string; failed?: boolean };

export function RadarSearch() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<SearchResult>();
  const input = useRef<HTMLInputElement>(null);
  const query = text.trim();
  const current = result?.query === query ? result : undefined;
  const publicPeople = current?.publicPeople;
  const hasResults = Boolean(current?.people.length || publicPeople?.length);

  useEffect(() => {
    if (!open || !query) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query, fallback: "exa" });
        const response = await fetch(`/api/people/search?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Search failed.");
        const matches = await response.json() as PeopleSearchResponse;
        if (!controller.signal.aborted) setResult({ query, ...matches });
      } catch {
        if (!controller.signal.aborted) setResult({ query, people: [], failed: true });
      }
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  function changeOpen(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setText("");
      setResult(undefined);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger render={<Button variant="ghost" className="min-h-11 justify-start gap-2 px-2.5 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground md:border-sidebar-border md:bg-background" />}>
        <Search aria-hidden="true" /> Search
      </DialogTrigger>
      <DialogContent closeLabel="Close search" initialFocus={input} className="radar-dialog max-w-lg p-5">
        <DialogTitle className="pr-12 font-heading text-2xl">Search Radar</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          Find people by name or public profile URL. Search uses Exa when Radar has no matches.
        </DialogDescription>
        <input ref={input} type="search" aria-label="Search people" value={text} maxLength={peopleQueryLimit}
          onChange={(event) => setText(event.target.value)}
          className="mt-4 min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-ring sm:text-sm"
        />
        {query && (
          <div className="mt-3">
            <p role="status" className={hasResults ? "sr-only" : "text-sm text-muted-foreground"}>
              {!current ? "Searching…" : current.failed ? "People search is unavailable." :
                current.people.length ? `${current.people.length} Radar results` :
                  publicPeople === null ? "No Radar matches. Exa search is unavailable." :
                    publicPeople?.length ? `${publicPeople.length} public profile candidates from Exa` : "No matching people."}
            </p>
            {!!current?.people.length && (
              <ul className="max-h-72 overflow-auto">
                {current.people.map(({ id, name, status }) => (
                  <li key={id}>
                    <Link href={`/people?person=${encodeURIComponent(id)}`} prefetch={false} onClick={() => changeOpen(false)}
                      className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2"
                    >
                      <span className="min-w-0 [overflow-wrap:anywhere] font-medium">{name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground capitalize">{status}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {!!publicPeople?.length && (
              <>
                <h3 className="mb-1 px-3 text-sm font-medium text-muted-foreground">Public profiles from Exa</h3>
                <ul className="max-h-60 overflow-auto">
                  {publicPeople.slice(0, 3).map(({ title, url }) => (
                    <li key={url}>
                      <Link href={researchPublicPersonHref(url)} prefetch={false} onClick={() => changeOpen(false)}
                        className="flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2"
                      >
                        <span className="min-w-0 [overflow-wrap:anywhere] font-medium">{title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">Research</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {publicPeople !== undefined && (
              <Link href={publicPeopleHref(query)} prefetch={false} onClick={() => changeOpen(false)}
                className={buttonVariants({ variant: "ghost", className: "mt-2 min-h-11 text-primary" })}
              >
                {publicPeople?.length ? "View all results" : publicPeople === null ? "Retry on Exa" : "Refine search"}
              </Link>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
