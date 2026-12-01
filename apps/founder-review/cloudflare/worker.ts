import type { D1Database } from "@cloudflare/workers-types";
import { searchD1People } from "../lib/server/d1-people-search";

const noStore = { "Cache-Control": "no-store" };

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function renderPeople(people: Awaited<ReturnType<typeof searchD1People>>) {
  if (!people.length) return "<p>No people found.</p>";
  return `<ul>${people.map(({ name, status }) => `<li><strong>${escapeHtml(name)}</strong><span>${escapeHtml(status)}</span></li>`).join("")}</ul>`;
}

function searchPage(query: string, result: string, status = 200) {
  return new Response(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Radar · People</title>
<style>
  :root{color-scheme:dark;font-family:system-ui,sans-serif;background:#121316;color:#f5f5f7}
  body{margin:0}header{padding:1rem 1.5rem;border-bottom:1px solid #343640;font-weight:650}
  main{max-width:42rem;margin:clamp(2rem,8vh,5rem) auto;padding:0 1.5rem}h1{font-size:2rem}
  label{display:block;margin-bottom:.5rem;color:#d9dbe1}
  form div{display:flex;flex-wrap:wrap;gap:.6rem}
  input,button{box-sizing:border-box;min-height:2.75rem;border-radius:.45rem;font:inherit;padding:.55rem .8rem}
  input{flex:1;min-width:12rem;background:#1c1e23;color:inherit;border:1px solid #565966}
  button{background:#dce2fb;color:#121316;border:0;font-weight:650;cursor:pointer}
  ul{list-style:none;padding:0}li{display:flex;justify-content:space-between;gap:1rem;padding:.75rem 0;border-bottom:1px solid #343640}li span,p{color:#c1c4d1}
</style>
<header>Radar</header>
<main>
  <h1>People search</h1>
  <form action="/people" method="get">
    <label for="q">Name or profile URL</label>
    <div><input id="q" name="q" type="search" maxlength="400" required value="${escapeHtml(query)}"><button>Search</button></div>
  </form>
  ${result}
</main>
</html>`, { status, headers: { ...noStore, "Content-Type": "text/html; charset=utf-8" } });
}

export default {
  async fetch(request: Request, { RADAR }: { RADAR: D1Database }) {
    const url = new URL(request.url);
    const api = url.pathname === "/api/people/search";
    if (!api && url.pathname !== "/" && url.pathname !== "/people") {
      return new Response("Not found", { status: 404 });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const query = url.searchParams.get("q")?.trim() ?? "";
    if (!query && !api) return searchPage("", "");
    if (!query || query.length > 400) {
      const error = "Enter a search term of 1 to 400 characters.";
      return api
        ? Response.json({ error }, { status: 400, headers: noStore })
        : searchPage("", `<p>${error}</p>`, 400);
    }
    try {
      const people = await searchD1People(RADAR, query);
      return api ? Response.json({ people }, { headers: noStore }) : searchPage(query, renderPeople(people));
    } catch {
      const error = "People search is temporarily unavailable.";
      return api
        ? Response.json({ error }, { status: 503, headers: noStore })
        : searchPage(query, `<p>${error}</p>`, 503);
    }
  },
};
