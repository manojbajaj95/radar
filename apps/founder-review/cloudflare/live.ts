import type { ExecutionContext } from "@cloudflare/workers-types";
import type { env } from "cloudflare:workers";
import handler from "vinext/server/fetch-handler";

const availablePages = new Set(["/people", "/founders", "/signals", "/settings", "/settings/scout"]);

export default {
  fetch(request: Request, bindings: typeof env, context: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname === "/") return Response.redirect(new URL("/people", url), 307);

    const canRead = request.method === "GET" || request.method === "HEAD";
    if (!canRead || (!availablePages.has(url.pathname) && url.pathname !== "/api/people/search")) {
      return new Response("This route is unavailable in the hosted Radar deployment.", { status: 404 });
    }
    return handler.fetch(request, bindings, context);
  },
};
