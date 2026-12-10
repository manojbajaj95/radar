"use client";

import { humanReviewFeedbackMaxLength, type HumanReviewStatus } from "@boldcap/domain/person";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export function HumanReviewForm({ personId, status, reviewId }: {
  personId: string;
  status: HumanReviewStatus;
  reviewId: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const reviewButton = useRef<HTMLButtonElement>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [error, setError] = useState("");
  const pending = saving || refreshing;
  const nextStatus = status === "seen" ? "needs_review" : "seen";
  const action = nextStatus === "seen" ? "Mark as seen" : "Reopen review";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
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
      setOpen(false);
      startTransition(() => router.refresh());
    } catch {
      setError("Radar could not save the human review. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(open, event) => {
      if (saving) event.cancel();
      else setOpen(open);
    }}>
      <Button ref={reviewButton} type="button" variant="outline" className="min-h-11" aria-haspopup="dialog" disabled={pending} onClick={() => {
        setError("");
        setOpen(true);
      }}>
        {action}
      </Button>
      <DialogContent className="radar-dialog z-60 max-w-md p-5 sm:p-6" closeLabel="Close feedback" finalFocus={reviewButton}>
        <DialogTitle className="pr-10 font-heading text-2xl">{action}</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">Add feedback to record why you’re changing the review status.</DialogDescription>
        <form method="post" onSubmit={submit} className="mt-4 space-y-4">
          <label className="grid gap-1.5 text-sm">
            Feedback
            <Textarea name="feedback" maxLength={humanReviewFeedbackMaxLength} rows={4} disabled={pending} required />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" className="min-h-11" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={pending}>{pending ? "Saving…" : "Save feedback"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
