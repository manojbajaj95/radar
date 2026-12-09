import type { Metadata } from "next";

import { AccessPage } from "@/components/access-page";
import { getRadarOAuthQuery, radarMcpScope } from "@/lib/server/auth";

import { ConsentForm } from "./consent-form";

export const metadata: Metadata = { title: "Connect to Radar · Boldcap Radar", referrer: "no-referrer" };

export default async function AuthorizeMcp({ searchParams }: PageProps<"/mcp/authorize">) {
  const query = await getRadarOAuthQuery(await searchParams);
  const redirectUri = query?.get("redirect_uri");
  const canConnect = query && redirectUri && query.get("scope")?.split(" ").includes(radarMcpScope);

  return (
    <AccessPage title={canConnect ? "Connect to Radar" : "Connection unavailable"}>
      {canConnect ? (
        <>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Allow the client at <strong className="text-foreground [overflow-wrap:anywhere]">{new URL(redirectUri).host || redirectUri}</strong> to
            search Radar and save people and founder reviews through MCP.
          </p>
          {query.get("scope")?.split(" ").includes("offline_access") && (
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">The client can stay connected after you close Radar.</p>
          )}
          <ConsentForm oauthQuery={query.toString()} />
        </>
      ) : (
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">This request is invalid or expired. Start the connection again from your MCP client.</p>
      )}
    </AccessPage>
  );
}
