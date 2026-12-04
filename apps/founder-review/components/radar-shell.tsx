import { MessageSquare, Radar, Settings, UsersRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { FeedbackDialog } from "@/components/feedback-dialog";
import { RadarSearch } from "@/components/radar-search";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const sections = [
  { href: "/people", label: "People", icon: UsersRound },
  { href: "/signals", label: "Signals", icon: Radar },
  { href: "/chat", label: "Chat", icon: MessageSquare },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function RadarShell({ active, children, viewport = false }: {
  active: typeof sections[number]["href"] | "/settings/scout";
  children: ReactNode;
  viewport?: boolean;
}) {
  return (
    <div className={cn("radar-shell min-h-dvh bg-background text-foreground md:grid md:grid-cols-[14rem_minmax(0,1fr)]", viewport && "flex h-dvh flex-col")}>
      <a href="#radar-main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-10 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
        Skip to content
      </a>
      <aside className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-sidebar-border bg-sidebar px-4 py-2.5 text-sidebar-foreground sm:px-6 md:sticky md:top-0 md:h-dvh md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:gap-8 md:border-r md:border-b-0 md:p-5">
        <Link href="/people" className="inline-flex min-h-11 items-center gap-2 rounded-sm font-heading text-xl tracking-tight text-foreground focus-visible:outline-2">
          <span className="text-sidebar-primary">Boldcap</span> Radar
        </Link>
        <nav aria-label="Main navigation" className="flex w-full flex-wrap gap-1 md:w-auto md:flex-1 md:flex-col md:flex-nowrap">
          <RadarSearch />
          {sections.filter(({ href }) => href !== "/chat" || process.env.RADAR_HOSTED_READ_ONLY !== "true").map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active === href ? "page" : href === "/settings" && active === "/settings/scout" ? "location" : undefined}
              className={cn(buttonVariants({ variant: "ghost" }), "min-h-11 justify-start px-2.5 text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-[current]:bg-sidebar-accent aria-[current]:text-sidebar-primary", href === "/settings" && "md:mt-auto")}
            >
              <Icon aria-hidden="true" />
              {label}
            </Link>
          ))}
          <FeedbackDialog />
        </nav>
      </aside>
      <main id="radar-main" tabIndex={-1} className={cn("min-w-0", viewport && "min-h-0 flex-1")}>
        {children}
      </main>
    </div>
  );
}
