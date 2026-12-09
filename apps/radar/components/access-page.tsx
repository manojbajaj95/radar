import type { ReactNode } from "react";

export function AccessPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="radar-access grid min-h-dvh place-items-center bg-background px-4 py-8 text-foreground">
      <section aria-labelledby="access-title" className="w-full max-w-md rounded-2xl border border-border bg-card p-5 sm:p-8">
        <p className="border-b border-border pb-4 font-heading text-xl tracking-tight">
          <span className="text-primary">Boldcap</span> Radar
        </p>
        <h1 id="access-title" className="mt-5 font-heading text-3xl tracking-tight text-balance sm:text-4xl">{title}</h1>
        {children}
      </section>
    </main>
  );
}
