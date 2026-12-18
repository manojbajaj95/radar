"use client";

import type { reviewProgress } from "@boldcap/ingestion/review-batches";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { PeopleFilterSelection } from "@/lib/people-filters";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type Progress = ReturnType<typeof reviewProgress> & { daily: number; enabled: boolean };
type Preview = { count: number; digest: string };
const Selection = createContext<{ ids: string[]; selected: string[]; toggle: (id?: string) => void } | null>(null);

export function ReviewCheckbox({ id, name }: { id?: string; name?: string }) {
  const selection = useContext(Selection);
  if (!selection) return null;
  const { ids, selected, toggle } = selection;
  const checked = id ? selected.includes(id) : !!ids.length && selected.length === ids.length;
  return (
    <label className="flex size-11 items-center justify-center">
      <input type="checkbox" className="size-4 accent-primary" checked={checked}
        ref={node => { if (node) node.indeterminate = !id && !checked && !!selected.length; }}
        aria-label={id ? `Select ${name}` : "Select this page"} onChange={() => toggle(id)} />
    </label>
  );
}

async function request<T>(body?: object): Promise<T> {
  const response = await fetch("/api/people/review-batches", body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not load AI reviews.");
  return result;
}

export function ReviewBatches({ ids, total, filters, children }: {
  ids: string[]; total: number; filters: PeopleFilterSelection; children: ReactNode;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [all, setAll] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [limit, setLimit] = useState("");
  const [progress, setProgress] = useState<Progress>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const size = all ? total : selected.length;
  const active = progress?.batches.some(batch => batch.running || (batch.queued && !batch.paused));
  useEffect(() => {
    if (busy) return;
    let cancelled = false;
    async function refresh() {
      try {
        const next = await request<Progress>();
        if (cancelled) return;
        setOffline(false);
        setProgress(next);
        if (active && !next.batches.some(b => b.running || (b.queued && !b.paused))) router.refresh();
      } catch {
        if (!cancelled) setOffline(true);
      }
    }
    void refresh();
    const timer = setInterval(refresh, active ? 5000 : 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [active, busy, router]);

  function clear() {
    setAll(false);
    setSelected([]);
    setError("");
  }
  function toggle(id?: string) {
    if (busy) return;
    setAll(false);
    setSelected(current => !id ? (current.length === ids.length ? [] : ids)
      : current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  }
  async function submit(action: "preview" | "start" | "pause" | "resume" | "retry", id?: number) {
    setBusy(true);
    setError("");
    const scope = { filters, ids: all ? "all" : selected };
    try {
      if (action === "preview") {
        const result = await request<Preview>({ action, ...scope });
        setPreview(result);
        setLimit(String(result.count));
      } else {
        const result = await request<Progress>(action === "start"
          ? { action, ...scope, digest: preview?.digest, limit: Number(limit) } : { action, id });
        setProgress(result);
        if (action === "start") {
          setPreview(undefined);
          clear();
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update the queue.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Selection.Provider value={{ ids, selected, toggle }}>
      {offline && <p role="alert">Could not refresh AI reviews. Retrying automatically.</p>}
      {progress?.batches.map(batch => (
        <section key={batch.id} className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
          <div className="min-w-48 flex-1">
            <strong>AI reviews #{batch.id}</strong> · {batch.queued || batch.running
              ? batch.paused ? "Paused" : !progress.enabled ? "Worker unavailable" :
                progress.starts >= progress.daily && batch.queued ? "Daily limit reached · resumes at midnight UTC" : "In progress"
              : "Finished"}
            <progress className="my-1 block h-1.5 w-full accent-primary" max={batch.total}
              value={batch.total - batch.queued - batch.running} aria-label="Batch progress" />
            <p className="text-muted-foreground">{batch.saved} saved · {batch.running} running · {batch.queued} queued · {batch.skipped} skipped · {batch.failed} failed</p>
          </div>
          {!!(batch.queued || batch.running) && <Button variant="outline" disabled={busy}
            onClick={() => submit(batch.paused ? "resume" : "pause", batch.id)}>{batch.paused ? "Resume" : "Pause"}</Button>}
          {!!batch.failed && <Button variant="outline" disabled={busy} onClick={() => {
            if (window.confirm(`Retry ${batch.failed} failed reviews using paid model and search calls?`)) void submit("retry", batch.id);
          }}>Retry failed</Button>}
        </section>
      ))}
      {!!ids.length && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground" aria-live="polite">{size ? `${size} selected${all ? " across all pages" : ""}` : "Select founders for AI review"}</span>
          {!all && selected.length === ids.length && total > ids.length &&
            <Button variant="link" disabled={busy} onClick={() => setAll(true)}>Select all {total} matching founders</Button>}
          {!!size && <Button variant="ghost" disabled={busy} onClick={clear}>Clear</Button>}
          <Button className="ml-auto" disabled={busy || !size} onClick={() => submit("preview")}>Run AI reviews</Button>
        </div>
      )}
      {error && !preview && <p className="mb-3 text-sm text-destructive" role="alert">{error}</p>}
      {children}
      <Dialog open={!!preview} onOpenChange={open => { if (!open && !busy) { setPreview(undefined); setError(""); } }}>
        <DialogContent closeLabel="Close review preview" className="max-w-md space-y-4 p-6 text-sm">
          <DialogTitle className="pr-10 font-heading text-2xl">{preview?.count} of {size} eligible</DialogTitle>
          <DialogDescription>Founders must be New and have a LinkedIn, GitHub, ORCID or Hugging Face profile. Radar skips saved reviews, human stage decisions and active jobs. AI can set Must Meet, Meet, Watch or Pass. Human review status stays unchanged.</DialogDescription>
          {!!preview?.count && <>
            <label className="flex items-center justify-between gap-3">Founders to review
              <input className="w-24 rounded-md border bg-background px-2 py-1" type="number" min={1} max={preview.count}
                value={limit} onChange={event => setLimit(event.target.value)} />
            </label>
            <p>Reviews run in name order using paid model and search calls. You can close this tab. Pausing lets running reviews finish.</p>
            {progress && <p className="text-muted-foreground">{progress.starts} of {progress.daily} daily review starts used. Resets at midnight UTC.</p>}
          </>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => { setPreview(undefined); setError(""); }}>Cancel</Button>
            {!!preview?.count && <Button disabled={busy || !Number.isInteger(Number(limit)) || Number(limit) < 1 || Number(limit) > preview.count}
              onClick={() => submit("start")}>Queue {limit} {limit === "1" ? "review" : "reviews"}</Button>}
          </div>
        </DialogContent>
      </Dialog>
    </Selection.Provider>
  );
}
