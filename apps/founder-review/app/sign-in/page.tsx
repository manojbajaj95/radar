import type { Metadata } from "next";

import { SignInForm } from "@/components/account-forms";

export const metadata: Metadata = { title: "Sign in · Boldcap Radar" };

export default function SignIn() {
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-5 py-10 text-foreground">
      <section aria-labelledby="sign-in-heading" className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <p className="font-heading text-xl tracking-tight"><span className="text-primary">Boldcap</span> Radar</p>
        <h1 id="sign-in-heading" className="mt-7 font-heading text-3xl tracking-tight">Sign in</h1>
        <SignInForm />
      </section>
    </main>
  );
}
