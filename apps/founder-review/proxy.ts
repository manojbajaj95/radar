import { NextResponse, type NextRequest } from "next/server";

import { getRadarSession } from "@/lib/server/auth";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/api/mcp") return NextResponse.next();

  const origin = new URL(process.env.FOUNDER_REVIEW_URL!);
  if (request.headers.get("host") !== origin.host && (request.method === "GET" || request.method === "HEAD")) {
    origin.pathname = pathname;
    origin.search = request.nextUrl.search;
    return NextResponse.redirect(origin, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (pathname.startsWith("/api/auth/")) return NextResponse.next();
  if (pathname === "/.well-known/oauth-authorization-server" ||
      pathname === "/.well-known/oauth-protected-resource" ||
      pathname === "/.well-known/oauth-protected-resource/api/mcp") {
    return NextResponse.next();
  }

  const session = await getRadarSession(request.headers);
  if (pathname === "/sign-in") {
    return session && !request.nextUrl.searchParams.has("sig") ? redirectTo("/chat") : NextResponse.next();
  }
  if (session) return NextResponse.next({ headers: { "Cache-Control": "private, no-store" } });
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in to Radar." }, { status: 401 });
  }
  return redirectTo("/sign-in");
}

function redirectTo(path: string) {
  return NextResponse.redirect(new URL(path, process.env.FOUNDER_REVIEW_URL), {
    status: 303,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export const config = {
  matcher: ["/((?!_next/static/|_next/image$|favicon\\.ico$|openreview-logo\\.png$).*)"],
};
