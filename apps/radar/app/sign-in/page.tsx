import type { Metadata } from "next";

import { AccessPage } from "@/components/access-page";
import { SignInForm } from "@/components/account-forms";
import { getRadarOAuthQuery } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Sign in · Boldcap Radar", referrer: "no-referrer" };

export default async function SignIn({ searchParams }: PageProps<"/sign-in">) {
  const oauthQuery = await getRadarOAuthQuery(await searchParams);
  return (
    <AccessPage title="Sign in">
      {oauthQuery && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Sign in to review the MCP connection request.</p>}
      <SignInForm oauthQuery={oauthQuery?.toString()} />
    </AccessPage>
  );
}
