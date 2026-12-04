import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createHash, timingSafeEqual } from "node:crypto";

import { radarDatabasePath } from "@/lib/server/radar-database";
import { radarD1 } from "@/lib/server/radar-d1";
import { createResearchMcpServer } from "@/lib/server/research-tools";

export const runtime = "nodejs";
export const maxDuration = 90;

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

export async function POST(request: Request) {
  const token = process.env.RADAR_MCP_TOKEN?.trim();
  if (!token) return new Response("Radar MCP is not configured.", { status: 503 });
  const authorization = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(authorization), digest(`Bearer ${token}`))) {
    return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }

  const hostedReadOnly = process.env.RADAR_HOSTED_READ_ONLY === "true";
  const db = await radarD1();
  if (hostedReadOnly && !db) return new Response("Radar CRM is unavailable.", { status: 503 });

  const server = createResearchMcpServer(db ?? radarDatabasePath(), { readOnly: hostedReadOnly });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
