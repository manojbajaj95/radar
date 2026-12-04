"use client";

import { MessageSquarePlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-field";
import { Textarea } from "@/components/ui/textarea";

export function FeedbackDialog() {
  return (
    <Dialog>
      <DialogTrigger render={
        <Button type="button" variant="ghost" className="min-h-11 justify-start px-2.5 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
          <MessageSquarePlus aria-hidden="true" />
          Feedback
        </Button>
      } />
      <DialogContent closeLabel="Close feedback" className="max-w-lg p-6">
        <DialogTitle className="pr-10 font-heading text-2xl">Feedback</DialogTitle>
        <DialogDescription className="mt-1 text-sm text-muted-foreground">
          This form is a preview. Closing it clears the fields.
        </DialogDescription>
        <div className="mt-5 grid gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            Type
            <NativeSelect name="type" defaultValue="">
              <option value="" disabled>Select a type</option>
              <option value="bug">Bug</option>
              <option value="idea">Idea</option>
              <option value="enhancement">Enhancement</option>
              <option value="other">Other</option>
            </NativeSelect>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Description
            <Textarea name="description" rows={5} className="min-h-28" />
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}
