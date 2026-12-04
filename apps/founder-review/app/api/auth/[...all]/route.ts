import { getRadarAuth } from "@/lib/server/auth";

const endpoints = new Set(["/api/auth/sign-in/email", "/api/auth/sign-out"]);

export function POST(request: Request) {
  if (!endpoints.has(new URL(request.url).pathname)) return new Response(null, { status: 404 });
  return getRadarAuth().handler(request);
}
