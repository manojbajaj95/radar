"use client";

import { humanReviewFeedbackMaxLength, personStatusSchema, type PersonStatus } from "@boldcap/domain/person";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";

import { PeopleSelect } from "@/components/people-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { personStatusLabels } from "@/lib/people-filters";

const stageOptions = personStatusSchema.options.map((value) => ({ value, label: personStatusLabels[value] }));

export function PipelineStageForm({ personId, stage, changeId }: {
  personId: string;
  stage: PersonStatus;
  changeId: number | null;
}) {
  const router = useRouter();
  const stageSelect = useRef<HTMLButtonElement>(null);
  const [nextStage, setNextStage] = useState<PersonStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  const pending = saving || refreshing;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !nextStage || nextStage === stage) return;
    const feedback = String(new FormData(event.currentTarget).get("feedback") ?? "").trim();
    if (!feedback) {
      setError("Enter a reason before saving.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/people/pipeline-stage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId, stage: nextStage, expectedStage: stage, expectedChangeId: changeId, feedback }),
      });
      if (!response.ok) {
        const result = await response.json();
        setError(result.error || "Radar could not save the pipeline stage.");
        return;
      }
      setNextStage(null);
      startTransition(() => router.refresh());
    } catch {
      setError("Radar could not save the pipeline stage. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={nextStage !== null} onOpenChange={(open, event) => {
      if (saving) event.cancel();
      else if (!open) setNextStage(null);
    }}>
      <PeopleSelect label="Pipeline stage" options={stageOptions} value={stage} disabled={pending} inline
        triggerRef={stageSelect} onChange={(option) => {
          setError("");
          setNextStage(option);
        }} />
      <DialogContent className="radar-dialog z-60 max-w-md p-5 sm:p-6" closeLabel="Close feedback" finalFocus={stageSelect}>
        <DialogTitle className="pr-10 font-heading text-2xl">
          {nextStage ? `Change stage to ${personStatusLabels[nextStage]}` : "Change pipeline stage"}
        </DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">Saving also marks this profile as Seen.</DialogDescription>
        <form method="post" onSubmit={submit} className="mt-4 space-y-4">
          <label className="grid gap-1.5 text-sm">
            Feedback
            <Textarea name="feedback" maxLength={humanReviewFeedbackMaxLength} rows={4} disabled={pending} required />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={() => setNextStage(null)}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={pending}>{pending ? "Saving…" : "Save stage"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
