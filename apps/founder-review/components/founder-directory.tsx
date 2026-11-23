"use client";

import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { CrmFounderProfile } from "@/components/crm-founder-profile";
import { Button } from "@/components/ui/button";
import type { FounderRecord } from "@/lib/review";

const foundersApi = "/api/crm/founders";
type FounderPage = { items: FounderRecord[]; nextCursor: string | null };
type RequestResult<T> = { data: T; error?: never } | { data?: never; error: string };

function useCrmRequest<T>(path: string | null, fallback: string) {
  const [attempt, setAttempt] = useState(0);
  const [response, setResponse] = useState<{ path: string; attempt: number; result: RequestResult<T> }>();

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();

    async function load(requestPath: string) {
      let result: RequestResult<T>;
      try {
        const response = await fetch(requestPath, { cache: "no-store", signal: controller.signal });
        const body = await response.json();
        result = response.ok ? { data: body as T } : { error: body.error || fallback };
      } catch {
        result = { error: fallback };
      }
      if (!controller.signal.aborted) setResponse({ path: requestPath, attempt, result });
    }

    void load(path);
    return () => controller.abort();
  }, [attempt, fallback, path]);

  return {
    result: response?.path === path && response.attempt === attempt ? response.result : undefined,
    retry: () => setAttempt((count) => count + 1),
  };
}

function RequestError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="space-y-3">
      <p role="alert" className="text-sm text-red-800">{message}</p>
      <Button variant="outline" onClick={retry}>Try again</Button>
    </div>
  );
}

export function FounderDirectory() {
  const selectedId = useSearchParams().get("person");
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const listPath = cursor ? `${foundersApi}?cursor=${encodeURIComponent(cursor)}` : foundersApi;
  const { result: list, retry: retryList } = useCrmRequest<FounderPage>(listPath, "Could not load founders.");
  const { result: profile, retry: retryProfile } = useCrmRequest<FounderRecord>(
    selectedId ? `${foundersApi}/${encodeURIComponent(selectedId)}` : null,
    "Could not load this founder.",
  );
  const nextCursor = list?.data?.nextCursor;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(17rem,1fr)_minmax(0,2fr)]">
      <section aria-label="Founder list" className={`overflow-hidden rounded-xl border border-[#e2e5dc] bg-white ${selectedId ? "hidden lg:block" : ""}`}>
        {!list && <p role="status" className="p-5 text-sm text-[#53614f]">Loading founders…</p>}
        {list?.error && <div className="p-5"><RequestError message={list.error} retry={retryList} /></div>}
        {list?.data && (
          list.data.items.length > 0 ? (
            <ul className="divide-y divide-[#edf0e9]">
              {list.data.items.map(({ id, personalDetails, companyDetails }) => {
                const subtitle = [personalDetails.jobTitle?.value, companyDetails?.name.value].filter(Boolean).join(" · ");
                return (
                  <li key={id}>
                    <Link
                      href={{ pathname: "/founders", query: { person: id } }}
                      aria-current={selectedId === id ? "true" : undefined}
                      className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-[#f3f5f0] focus-visible:-outline-offset-2 focus-visible:outline-2 aria-[current=true]:bg-[#e6ede1] sm:px-5"
                    >
                      <div className="min-w-0">
                        <span className="block break-words text-sm font-semibold">{personalDetails.name.value || "Unnamed person"}</span>
                        {subtitle && <span className="mt-1 block break-words text-xs text-[#53614f]">{subtitle}</span>}
                      </div>
                      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[#647461]" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="p-5 text-sm text-[#53614f]">{cursor ? "No founders on this page." : "No founders in Twenty yet."}</p>
        )}
        {(list?.data?.items.length || cursor) ? (
          <nav aria-label="Founder pages" className="flex items-center justify-between gap-2 border-t border-[#e2e5dc] p-3">
            <Button variant="outline" disabled={!cursor || !list} onClick={() => setCursors((current) => current.slice(0, -1))}>
              <ChevronLeft aria-hidden="true" /> Previous
            </Button>
            <span aria-live="polite" className="text-xs whitespace-nowrap text-[#53614f]">Page {cursors.length + 1}</span>
            <Button variant="outline" disabled={!nextCursor} onClick={() => nextCursor && setCursors((current) => [...current, nextCursor])}>
              Next <ChevronRight aria-hidden="true" />
            </Button>
          </nav>
        ) : null}
      </section>

      {selectedId ? (
        <section aria-label="Founder profile" className="min-w-0">
          <Link href="/founders" className="mb-4 inline-flex items-center gap-2 rounded-sm text-sm font-medium text-[#314936] hover:underline focus-visible:outline-2 lg:hidden">
            <ArrowLeft aria-hidden="true" className="size-4" /> Back to founders
          </Link>
          {!profile && <p role="status" className="rounded-xl border border-[#e2e5dc] bg-white p-5 text-sm text-[#53614f]">Loading profile…</p>}
          {profile?.error && <div className="rounded-xl border border-[#e2e5dc] bg-white p-5"><RequestError message={profile.error} retry={retryProfile} /></div>}
          {profile?.data && <CrmFounderProfile key={profile.data.id} record={profile.data} />}
        </section>
      ) : (
        <div className="hidden rounded-xl border border-dashed border-[#d5ded0] p-6 text-sm text-[#53614f] lg:block">
          Select a founder to view their profile.
        </div>
      )}
    </div>
  );
}
