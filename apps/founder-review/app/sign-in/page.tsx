import type { Metadata } from "next";

import { SignInForm } from "@/components/account-forms";
import { getRadarOAuthQuery } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Sign in · Boldcap Radar", referrer: "no-referrer" };

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const oauthQuery = await getRadarOAuthQuery(await searchParams);
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-5 py-10 text-foreground">
      <section aria-labelledby="sign-in-heading" className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <p className="font-heading text-xl tracking-tight"><span className="text-primary">Boldcap</span> Radar</p>
        <h1 id="sign-in-heading" className="mt-7 font-heading text-3xl tracking-tight">Sign in</h1>
        {oauthQuery && <p className="mt-2 text-sm text-muted-foreground">Sign in to review the MCP connection request.</p>}
        <SignInForm oauthQuery={oauthQuery?.toString()} />
      </section>
    </main>
  );
}
