"use client";

import { conferenceDefaultYear } from "@boldcap/scout/conference-paper-candidate";
import { scoutSources } from "@boldcap/scout/source-catalog";
import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/native-field";

export function ScoutRunForm({ initialSource }: { initialSource?: string }) {
  const router = useRouter();
  const [sourceId, setSourceId] = useState(initialSource ?? "hacker-news");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ error: boolean; message: string }>();
  const source = scoutSources.find(({ id }) => id === sourceId) ?? scoutSources[0];

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (running) return;
    const option = new FormData(event.currentTarget).get("option");
    setRunning(true);
    setResult(undefined);

    try {
      const response = await fetch("/api/scout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: source.id, option: typeof option === "string" ? option : undefined }),
      });
      const data: { status?: string; message?: string; signals?: number; peopleCreated?: number; error?: string } = await response.json();
      if (!response.ok) {
        throw new Error(data.error ?? "Scout could not complete this run. Try again.");
      }
      if (typeof data.message === "string" && ["already-ingested", "in-progress", "empty"].includes(data.status ?? "")) {
        setResult({ error: false, message: data.message });
        return;
      }
      if (data.status !== "ingested" || typeof data.signals !== "number" || typeof data.peopleCreated !== "number") {
        throw new Error("Scout could not complete this run. Try again.");
      }
      setResult({
        error: false,
        message: data.signals === 0
          ? `${source.name} returned no signals.`
          : `${source.name} returned ${data.signals} ${data.signals === 1 ? "signal" : "signals"}. ${data.peopleCreated} ${data.peopleCreated === 1 ? "person added" : "people added"}.`,
      });
      router.refresh();
    } catch (error) {
      setResult({ error: true, message: error instanceof Error ? error.message : "Could not run Scout. Try again." });
    } finally {
      setRunning(false);
    }
  }

  return (
    <section id="run-scout" aria-labelledby="run-scout-title" className="scroll-mt-4 rounded-xl border border-border bg-card px-4 py-4 sm:px-5">
      <h2 id="run-scout-title" className="font-heading text-xl">Run Scout</h2>
      <form onSubmit={run} className="mt-3 flex flex-wrap items-end gap-3">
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
          {running ? "Running…" : "Run source"}
        </Button>
      </form>
      {running && <p role="status" className="mt-3 text-sm text-muted-foreground">Collecting from {source.name}…</p>}
      {result && (
        <p role={result.error ? "alert" : "status"} className={result.error ? "mt-3 text-sm text-destructive" : "mt-3 text-sm text-foreground"}>
          {result.message}
        </p>
      )}
    </section>
  );
}
