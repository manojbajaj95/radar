import { getRadarAuth } from "@/lib/server/auth";

const publicGets = new Set([
  "/api/auth/jwks",
  "/api/auth/oauth2/authorize",
]);

const publicPosts = new Set([
  "/api/auth/sign-in/email",
  "/api/auth/sign-out",
  "/api/auth/oauth2/consent",
  "/api/auth/oauth2/register",
  "/api/auth/oauth2/revoke",
  "/api/auth/oauth2/token",
]);

function forward(request: Request, endpoints: Set<string>) {
  if (!endpoints.has(new URL(request.url).pathname)) return new Response(null, { status: 404 });
  return getRadarAuth().handler(request);
}

export function GET(request: Request) {
  return forward(request, publicGets);
}

export function POST(request: Request) {
  if (new URL(request.url).pathname === "/api/auth/oauth2/consent" &&
      request.headers.get("origin") !== process.env.FOUNDER_REVIEW_URL) {
    return new Response(null, { status: 403 });
  }
  return forward(request, publicPosts);
}
