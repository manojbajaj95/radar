"use client";

import { feedbackDescriptionLimit, feedbackTypes, type FeedbackType } from "@boldcap/domain/product-feedback";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-field";
import { Textarea } from "@/components/ui/textarea";
import { saveProductFeedback } from "@/lib/product-feedback-client";

export function FeedbackDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setError("");
    try {
      await saveProductFeedback({ action: "submit", type: data.get("type") as FeedbackType, description: String(data.get("description") ?? "") });
      setOpen(false);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not submit feedback.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (saving) return;
      setError("");
      setOpen(next);
    }}>
      <DialogTrigger render={
        <Button type="button" className="h-11 px-3">
          <Plus aria-hidden="true" />
          New feedback
        </Button>
      } />
      <DialogContent closeLabel="Close feedback" className="radar-dialog max-w-lg p-5 sm:p-6">
        <DialogTitle className="pr-10 font-heading text-2xl">New feedback</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          Your submission will appear in Backlog for the Radar team.
        </DialogDescription>
        <form className="mt-5 grid gap-4" onSubmit={submit}>
          <label className="grid gap-1.5 text-sm font-medium">
            Type
            <NativeSelect name="type" defaultValue="" required disabled={saving}>
              <option value="" disabled>Select a type</option>
              {Object.entries(feedbackTypes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </NativeSelect>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Description
            <Textarea name="description" rows={5} className="min-h-28" required maxLength={feedbackDescriptionLimit} disabled={saving} />
          </label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={saving} className="h-11 justify-self-end px-4">
            {saving ? "Submitting…" : "Submit feedback"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
