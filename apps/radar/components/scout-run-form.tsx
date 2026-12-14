"use client";

import { conferenceDefaultYear } from "@boldcap/scout/conference-paper-candidate";
import { scoutSources } from "@boldcap/scout/source-catalog";
import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { readScoutCollectionJob } from "@boldcap/ingestion/scout-jobs";

import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/native-field";

export function ScoutRunForm({ initialSource }: { initialSource?: string }) {
  const router = useRouter();
  const [sourceId, setSourceId] = useState(initialSource ?? "github-prs");
  const [running, setRunning] = useState(false);
  const [activeJob, setActiveJob] = useState<{ id: string; source: string }>();
  const [result, setResult] = useState<{ error: boolean; message: string }>();
  const source = scoutSources.find(({ id }) => id === sourceId) ?? scoutSources[0];

  useEffect(() => {
    if (!activeJob) return;
    const { id, source: name } = activeJob;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let refreshed = false;
    async function poll() {
      try {
        const response = await fetch(`/api/scout?job=${encodeURIComponent(id)}`, { signal: controller.signal });
        if (!response.ok) {
          if (response.status < 500) {
            setResult({ error: true, message: "Scout job status is unavailable. Reload the page and try again." });
            return;
          }
          throw new Error("Scout job status is unavailable.");
        }
        const job: NonNullable<ReturnType<typeof readScoutCollectionJob>> = await response.json();
        if (controller.signal.aborted) return;
        if (job.status === "failed") {
          setResult({ error: true, message: `${name}: ${job.error ?? "Collection failed."}` });
          return;
        }
        if (job.status === "completed") {
          const { queued, running: processing, completed, failed, conflicts, people } = job.profiles;
          const pending = queued + processing;
          setResult({ error: false, message: [
            job.alreadyCollected ? `${name} was already collected.` : `${name}: ${job.signals ?? 0} signals collected.`,
            `${people} ${people === 1 ? "person" : "people"} linked.`,
            completed ? `${completed} profile jobs processed.` : "",
            pending ? `${pending} profile jobs pending.` : "",
            failed ? `${failed} profile jobs failed.` : "",
            conflicts ? `${conflicts} identity conflicts.` : "",
          ].filter(Boolean).join(" ") });
          if (!refreshed || !pending) router.refresh();
          refreshed = true;
          if (!pending) return;
        } else {
          setResult({ error: false, message: job.status === "running" ? `Collecting from ${name}…` : `${name} is queued.` });
        }
      } catch {
        if (controller.signal.aborted) return;
        setResult({ error: false, message: "Reconnecting to Scout job status…" });
      }
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 2_000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [activeJob, router]);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running) return;
    const option = new FormData(event.currentTarget).get("option");
    setRunning(true);
    setActiveJob(undefined);
    setResult(undefined);

    try {
      const response = await fetch("/api/scout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: source.id, option: typeof option === "string" ? option : undefined }),
      });
      const data: { id?: string; error?: string } = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Scout could not complete this run. Try again.");
      }
      if (!data.id) throw new Error("Scout could not queue this run. Try again.");
      setActiveJob({ id: data.id, source: source.name });
      setResult({ error: false, message: `${source.name} is queued.` });
    } catch (error) {
      setResult({ error: true, message: error instanceof Error ? error.message : "Could not run Scout. Try again." });
    } finally {
      setRunning(false);
    }
  }

  return (
    <section id="run-scout" aria-labelledby="run-scout-title" className="scroll-mt-4 rounded-xl border border-border bg-card px-4 py-5 sm:px-5">
      <h2 id="run-scout-title" className="font-heading text-xl">Run Scout</h2>
      <form onSubmit={run} aria-busy={running} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="grid w-full min-w-0 gap-1.5 text-sm sm:w-60">
          <span>Scout source</span>
          <NativeSelect value={sourceId} disabled={running} onChange={(event) => { setSourceId(event.target.value); setResult(undefined); }}>
            {scoutSources.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </NativeSelect>
        </label>

        {source.input !== "none" && (
          <label key={source.id} className="grid w-full min-w-0 gap-1.5 text-sm sm:w-44">
            {source.input === "date" && (
              <>
                <span>Edition date <span className="text-muted-foreground">(optional)</span></span>
                <Input name="option" type="date" disabled={running} />
              </>
            )}
            {source.input === "year" && (
              <>
                <span>Conference year</span>
                <Input name="option" inputMode="numeric" pattern="20[0-9]{2}" maxLength={4} defaultValue={conferenceDefaultYear(source.id)} disabled={running} />
              </>
            )}
            {source.input === "topic" && (
              <>
                <span>Topic slug</span>
                <Input name="option" placeholder="ai-infrastructure" maxLength={80} required disabled={running} />
              </>
            )}
          </label>
        )}

        <Button type="submit" size="lg" className="min-h-11" disabled={running}>
          <Play aria-hidden="true" />
          {running ? "Queueing…" : "Run source"}
        </Button>
      </form>
      {result && (
        <p role={result.error ? "alert" : "status"} className={`mt-4 border-t border-border pt-3 text-sm leading-relaxed [overflow-wrap:anywhere] ${result.error ? "text-destructive" : "text-foreground"}`}>
          {result.message}
        </p>
      )}
    </section>
  );
}
