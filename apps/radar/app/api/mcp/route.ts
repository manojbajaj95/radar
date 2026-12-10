import { requireMcpAuth } from "@better-auth/mcp";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import { getRadarAuth, radarMcpScope } from "@/lib/server/auth";
import { radarDatabasePath } from "@/lib/server/radar-database";
import { createResearchMcpServer } from "@/lib/server/research-tools";

export const runtime = "nodejs";
export const maxDuration = 90;

async function handleMcp(request: Request, claims: { sub?: string }) {
  // A signed token can outlive the Radar account it was issued to.
  const { internalAdapter } = await getRadarAuth().$context;
  if (!claims.sub || !await internalAdapter.findUserById(claims.sub)) {
    const metadata = new URL("/.well-known/oauth-protected-resource/api/mcp", process.env.FOUNDER_REVIEW_URL);
    return Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Sign in to Radar." }, id: null }, {
      status: 401,
      headers: { "WWW-Authenticate": `Bearer error="invalid_token", resource_metadata="${metadata.href}"` },
    });
  }
  const server = createResearchMcpServer(radarDatabasePath());
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

function authorizeMcp(request: Request) {
  const origin = process.env.FOUNDER_REVIEW_URL!;
  return requireMcpAuth(getRadarAuth(), handleMcp, {
    resource: new URL("/api/mcp", origin).href,
    issuer: origin,
    requiredScopes: [radarMcpScope],
  })(request);
}

export const GET = authorizeMcp;
export const POST = authorizeMcp;
