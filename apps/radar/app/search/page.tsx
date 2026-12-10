import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";

import { RadarShell } from "@/components/radar-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/native-field";
import { peopleQueryLimit, peopleQuerySchema, researchPublicPersonHref } from "@/lib/people-search";
import { searchPublicPeople } from "@/lib/server/people-search";
import { assertLocalRadarPage } from "@/lib/server/radar-database";

export const metadata: Metadata = { title: "Exa People Search · Boldcap Radar" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  await assertLocalRadarPage();
  const { q } = await searchParams;
  const query = peopleQuerySchema.safeParse(q).data;

  return (
    <RadarShell active="/search">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Exa People Search</h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
          Find public profiles by name, company, or profile URL.
        </p>
        <Form action="/search" prefetch={false} className="mt-6 flex gap-2">
          <label htmlFor="people-query" className="sr-only">Search public profiles</label>
          <Input id="people-query" key={query} name="q" type="search" defaultValue={query} maxLength={peopleQueryLimit}
            autoComplete="off" className="flex-1" required
          />
          <Button type="submit" className="min-h-11 shrink-0">Search</Button>
        </Form>
        {query && (
          <Suspense key={query} fallback={<p role="status" className="mt-6 text-sm text-muted-foreground">Searching Exa…</p>}>
            <PublicPeopleResults query={query} />
          </Suspense>
        )}
      </div>
    </RadarShell>
  );
}

async function PublicPeopleResults({ query }: { query: string }) {
  const results = await searchPublicPeople(query);
  if (!results?.length) {
    return (
      <p role="status" className="mt-6 text-sm text-muted-foreground">
        {results === null ? "Exa search is unavailable. Submit the search again to retry."
          : "No public profiles found. Try adding a company, role, or location."}
      </p>
    );
  }

  return (
    <section aria-labelledby="public-results-title" className="mt-8">
      <h2 id="public-results-title" className="text-sm font-medium text-muted-foreground">
        {results.length} {results.length === 1 ? "public profile candidate" : "public profile candidates"}
      </h2>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {results.map(({ title, url, excerpt }) => (
          <li key={url} className="grid min-w-0 gap-x-6 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h3 className="font-medium">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{new URL(url).hostname}</p>
              {excerpt && <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">{excerpt}</p>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a href={url} target="_blank" rel="noreferrer" aria-label={`Open profile for ${title} (new tab)`}
                className={buttonVariants({ variant: "outline", className: "min-h-11" })}
              >
                Open profile <ArrowUpRight aria-hidden="true" />
              </a>
              <Link href={researchPublicPersonHref(url)} prefetch={false} aria-label={`Research ${title}`}
                className={buttonVariants({ className: "min-h-11" })}
              >
                Research
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
