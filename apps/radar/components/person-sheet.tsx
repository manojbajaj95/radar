"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export function PersonSheet({ name, closeHref, triggerId, actions, children }: {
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
      <DialogContent className="radar-dialog top-0 right-0 left-auto flex h-dvh max-h-none w-full max-w-xl translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none border-y-0 border-r-0 shadow-xl" finalFocus={() => (
        (triggerId ? document.getElementById(triggerId) : null) ?? document.getElementById("people-title")
      )}>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-8 sm:px-8 sm:pt-8">
          <DialogTitle className="pr-11 font-heading text-3xl leading-tight [overflow-wrap:anywhere] text-balance sm:text-4xl">
            {name}
          </DialogTitle>
          <DialogDescription className="sr-only">Saved profile details, sources, and the latest research brief.</DialogDescription>
          {actions && <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-border pb-4">{actions}</div>}
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
