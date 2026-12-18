import { ChevronRight, ClipboardCheck, Download, Radar, Users } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { RadarShell } from "@/components/radar-shell";
import { buttonVariants } from "@/components/ui/button";
import { assertLocalRadarPage } from "@/lib/server/radar-database";
import { getRadarAdminSession } from "@/lib/server/radar-accounts";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Settings · Boldcap Radar" };

export default async function Settings() {
  await assertLocalRadarPage();
  const admin = await getRadarAdminSession(await headers());
  const origin = process.env.FOUNDER_REVIEW_URL;
  const endpoint = origin ? new URL("/api/mcp", origin).href : undefined;
  const claudeConfig = endpoint && JSON.stringify({
    mcpServers: {
      radar: {
        type: "http",
        url: endpoint,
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
        <Link href="/settings/rubrics" className="mt-5 flex items-center gap-4 rounded-xl border border-border bg-card p-4 hover:bg-muted focus-visible:outline-2 sm:px-5">
          <ClipboardCheck aria-hidden="true" className="size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <h2 className="font-heading text-xl">Evaluation rubrics</h2>
            <p className="mt-1 text-sm text-muted-foreground">Read the founder-review skill and the criteria for Must Meet, Meet, Watch and Pass.</p>
          </div>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary" />
        </Link>
        {admin && (
          <Link href="/settings/accounts" className="mt-5 flex items-center gap-4 rounded-xl border border-border bg-card p-4 hover:bg-muted focus-visible:outline-2 sm:px-5">
            <Users aria-hidden="true" className="size-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <h2 className="font-heading text-xl">Accounts</h2>
              <p className="mt-1 text-sm text-muted-foreground">Manage who can sign in to Radar.</p>
            </div>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-primary" />
          </Link>
        )}
        <section aria-labelledby="mcp-heading" className="mt-5 space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5">
          <div>
            <h2 id="mcp-heading" className="font-heading text-xl">MCP connections</h2>
            {endpoint && <p className="mt-2 w-fit max-w-full rounded-md border border-border bg-background px-2.5 py-2 font-mono text-sm text-muted-foreground [overflow-wrap:anywhere]">{endpoint}</p>}
          </div>
          <div className="space-y-3 border-t border-border pt-4">
            <h3 className="font-heading text-lg">Claude Code</h3>
            {claudeConfig && (
              <a
                className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 max-w-full py-2 text-left whitespace-normal")}
                href={`data:application/json;charset=utf-8,${encodeURIComponent(`${claudeConfig}\n`)}`}
                download=".mcp.json"
              >
                <Download aria-hidden="true" />
                Download Claude Code setup
              </a>
            )}
            <ol className="max-w-[68ch] list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
              <li>Place the downloaded file in your project as <code>.mcp.json</code>. If the file exists, merge the <code>radar</code> entry into <code>mcpServers</code>.</li>
              <li>Open Claude Code in that project and run <code>/mcp</code>. Select Radar, then sign in to Radar and approve access.</li>
            </ol>
            <p className="text-sm text-muted-foreground">Try asking Claude to look up a person in Radar by name or public profile URL.</p>
          </div>
          <div className="space-y-2 border-t border-border pt-4">
            <h3 className="font-heading text-lg">ChatGPT</h3>
            <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
              Add a custom MCP server with the HTTPS URL above and choose OAuth. Sign in to Radar when prompted and approve access.
            </p>
            <a className="inline-flex min-h-11 items-center rounded-sm text-sm text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring" href="https://developers.openai.com/api/docs/guides/custom-mcp-server">
              ChatGPT custom MCP setup
            </a>
          </div>
        </section>
      </div>
    </RadarShell>
  );
}
