import { ChevronRight, Download, Radar } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { RadarShell } from "@/components/radar-shell";
import { buttonVariants } from "@/components/ui/button";
import { assertLocalRadarPage } from "@/lib/server/radar-database";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Settings · Boldcap Radar" };

export default async function Settings() {
  await assertLocalRadarPage();
  const origin = process.env.FOUNDER_REVIEW_URL;
  const endpoint = origin ? new URL("/api/mcp", origin).href : undefined;
  const configured = Boolean(process.env.RADAR_MCP_TOKEN?.trim());
  const claudeConfig = endpoint && JSON.stringify({
    mcpServers: {
      radar: {
        type: "http",
        url: endpoint,
        headers: { Authorization: "Bearer ${RADAR_MCP_TOKEN}" },
      },
    },
  }, null, 2);

  return (
    <RadarShell active="/settings">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <h1 className="mb-7 font-heading text-4xl tracking-tight sm:mb-9 sm:text-5xl">Settings</h1>
        <Link href="/settings/scout" className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 hover:bg-muted focus-visible:outline-2 sm:px-5">
          <Radar aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-xl">Scout</h2>
            <p className="mt-1 text-sm text-muted-foreground">View discovery sources and their run options.</p>
          </div>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary" />
        </Link>
        <section aria-labelledby="mcp-heading" className="mt-4 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5">
          <div>
            <h2 id="mcp-heading" className="font-heading text-xl">MCP connections</h2>
            {endpoint && <p className="mt-1 break-all font-mono text-sm text-muted-foreground">{endpoint}</p>}
            {!configured && (
              <p className="mt-2 text-sm text-muted-foreground">
                Set <code>RADAR_MCP_TOKEN</code> in the Radar server environment to enable connections.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Claude Code</h3>
            {claudeConfig && (
              <a
                className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
                href={`data:application/json;charset=utf-8,${encodeURIComponent(`${claudeConfig}\n`)}`}
                download=".mcp.json"
              >
                <Download aria-hidden="true" />
                Download Claude Code setup
              </a>
            )}
            <ol className="ml-5 list-decimal space-y-1 text-sm text-muted-foreground">
              <li>Place the downloaded file in your project as <code>.mcp.json</code>. If the file exists, merge the <code>radar</code> entry into <code>mcpServers</code>.</li>
              <li>Set <code>RADAR_MCP_TOKEN</code> in the environment that launches Claude Code. Use the token provided by your Radar administrator.</li>
              <li>Open Claude Code in that project, approve the Radar server, and run <code>/mcp</code> to check the connection.</li>
            </ol>
            <p className="text-sm text-muted-foreground">Try asking Claude to look up a person in Radar by name or public profile URL.</p>
            {process.env.RADAR_HOSTED_READ_ONLY === "true" && (
              <p className="text-sm text-muted-foreground">This deployment provides read-only CRM lookup.</p>
            )}
          </div>
          <div className="space-y-1 border-t border-border pt-4">
            <h3 className="text-sm font-semibold">ChatGPT</h3>
            <p className="text-sm text-muted-foreground">
              Connecting Radar as a ChatGPT plugin requires OAuth support. This Radar endpoint authenticates with a bearer token.
            </p>
            <a className="text-sm text-primary underline underline-offset-4" href="https://developers.openai.com/api/docs/guides/custom-mcp-server">
              ChatGPT custom MCP setup
            </a>
          </div>
        </section>
      </div>
    </RadarShell>
  );
}
