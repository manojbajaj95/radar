"use client";

import { humanReviewFeedbackMaxLength, humanReviewStatusSchema, type HumanReviewStatus } from "@boldcap/domain/person";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-field";
import { Textarea } from "@/components/ui/textarea";
import { humanReviewLabels } from "@/lib/people-filters";

export function HumanReviewForm({ personId, status, reviewId }: {
  personId: string;
  status: HumanReviewStatus;
  reviewId: number | null;
}) {
  const router = useRouter();
  const [nextStatus, setNextStatus] = useState<HumanReviewStatus | null>(null);
  const statusSelect = useRef<HTMLSelectElement>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  const pending = saving || refreshing;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !nextStatus || nextStatus === status) return;
    const feedback = String(new FormData(event.currentTarget).get("feedback") ?? "").trim();
    if (!feedback) {
      setError("Enter feedback before saving.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/people/human-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          personId, status: nextStatus, expectedReviewId: reviewId, feedback,
        }),
      });
      if (!response.ok) {
        const result = await response.json();
        setError(result.error || "Radar could not save the human review.");
        return;
      }
      setNextStatus(null);
      startTransition(() => router.refresh());
    } catch {
      setError("Radar could not save the human review. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={nextStatus !== null} onOpenChange={(open, event) => {
      if (saving) event.cancel();
      else if (!open) setNextStatus(null);
    }}>
      <NativeSelect ref={statusSelect} aria-label="Human review status" className="w-auto" value={status} onChange={(event) => {
        const option = humanReviewStatusSchema.safeParse(event.currentTarget.value).data;
        if (!option || option === status || pending) return;
        setError("");
        setNextStatus(option);
      }}>
        {humanReviewStatusSchema.options.map((option) => (
          <option key={option} value={option}>{humanReviewLabels[option]}</option>
        ))}
      </NativeSelect>
      <DialogContent className="radar-dialog z-60 max-w-md p-5 sm:p-6" closeLabel="Close feedback" finalFocus={statusSelect}>
        <DialogTitle className="pr-10 font-heading text-2xl">{nextStatus === "seen" ? "Mark as seen" : "Reopen review"}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">Add feedback to record why you’re changing the review status.</DialogDescription>
        <form method="post" onSubmit={submit} className="mt-4 space-y-4">
          <label className="grid gap-1.5 text-sm">
            Feedback
            <Textarea name="feedback" maxLength={humanReviewFeedbackMaxLength} rows={4} disabled={pending} required />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={() => setNextStatus(null)}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={pending}>{pending ? "Saving…" : "Save feedback"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
