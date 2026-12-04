import type { Metadata } from "next";

import { getRadarOAuthQuery, radarMcpScope } from "@/lib/server/auth";

import { ConsentForm } from "./consent-form";

export const metadata: Metadata = { title: "Connect to Radar · Boldcap Radar", referrer: "no-referrer" };

export default async function AuthorizeMcp({ searchParams }: PageProps<"/mcp/authorize">) {
  const query = await getRadarOAuthQuery(await searchParams);
  const redirectUri = query?.get("redirect_uri");
  const canConnect = query && redirectUri && query.get("scope")?.split(" ").includes(radarMcpScope);

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-5 py-10 text-foreground">
      <section aria-labelledby="mcp-consent-heading" className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <p className="font-heading text-xl tracking-tight"><span className="text-primary">Boldcap</span> Radar</p>
        <h1 id="mcp-consent-heading" className="mt-7 font-heading text-3xl tracking-tight">Connect to Radar</h1>
        {canConnect ? (
          <>
            <p className="mt-3 text-sm text-muted-foreground">
              Allow the client at <strong className="break-all text-foreground">{new URL(redirectUri).host || redirectUri}</strong> to
              search Radar and save people and founder reviews through MCP.
            </p>
            {query.get("scope")?.split(" ").includes("offline_access") && (
              <p className="mt-2 text-sm text-muted-foreground">The client can stay connected after you close Radar.</p>
            )}
            <ConsentForm oauthQuery={query.toString()} />
          </>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">This request is invalid or expired. Start the connection again from your MCP client.</p>
        )}
      </section>
    </main>
  );
}
