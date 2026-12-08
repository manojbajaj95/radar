"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export function PersonDialog({ name, closeHref, triggerId, actions, children }: {
  name: string;
  closeHref: string;
  triggerId?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(true);

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      setOpen(nextOpen);
      if (!nextOpen) router.replace(closeHref, { scroll: false });
    }}>
      <DialogContent className="radar-dialog max-w-3xl p-5 sm:p-8" finalFocus={() => (
        (triggerId ? document.getElementById(triggerId) : null) ?? document.getElementById("people-title")
      )}>
        <DialogTitle className="pr-10 font-heading text-3xl leading-tight break-words text-balance sm:text-4xl">
          {name}
        </DialogTitle>
        <DialogDescription className="sr-only">Saved profile details, sources, and the latest research brief.</DialogDescription>
        {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
        {children}
      </DialogContent>
    </Dialog>
  );
}
