import { History, MessageSquare, MessageSquarePlus, Radar, Settings, UsersRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { SignOutButton } from "@/components/account-forms";
import { RadarSearch } from "@/components/radar-search";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const sections = [
  { href: "/people", label: "People", icon: UsersRound },
  { href: "/signals", label: "Signals", icon: Radar },
  { href: "/chat", label: "Chat", icon: MessageSquare },
] as const;

export function RadarShell({ active, children, viewport = false }: {
  active: typeof sections[number]["href"] | "/settings" | "/settings/scout" | "/settings/rubrics" | "/feedback" | "/changelog" | "/search";
  children: ReactNode;
  viewport?: boolean;
}) {
  return (
    <div className={cn("radar-shell min-h-dvh bg-background text-foreground md:grid md:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[14rem_minmax(0,1fr)]", viewport && "flex h-dvh flex-col")}>
      <a href="#radar-main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-30 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">
        Skip to content
      </a>
      <header className="shrink-0 border-b border-sidebar-border bg-sidebar px-3 pt-1 pb-2 text-sidebar-foreground sm:px-6 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:overflow-y-auto md:border-r md:border-b-0 md:p-4">
        <div className="flex items-center justify-between gap-2 md:flex-col md:items-stretch md:gap-4">
          <Link href="/people" className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-sm px-1 font-heading text-xl tracking-tight text-foreground focus-visible:outline-2 focus-visible:outline-sidebar-ring md:px-2.5">
            <span className="text-sidebar-primary">Boldcap</span> Radar
          </Link>
          <RadarSearch />
        </div>
        <div className="mt-1 flex items-center gap-1 md:mt-5 md:flex-1 md:flex-col md:items-stretch md:gap-4">
          <nav aria-label="Main navigation" className="grid min-w-0 flex-1 grid-cols-3 gap-0.5 md:flex md:flex-col md:gap-1">
            {sections.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={active === href ? "page" : undefined}
                className={cn(buttonVariants({ variant: "ghost" }), "h-12 min-w-0 flex-col gap-0.5 px-0 text-xs hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:z-10 aria-[current]:border-sidebar-border aria-[current]:bg-sidebar-accent aria-[current]:text-sidebar-primary md:h-11 md:flex-row md:justify-start md:gap-2.5 md:px-2.5 md:text-sm")}
              >
                <Icon aria-hidden="true" />
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex shrink-0 gap-0.5 border-l border-sidebar-border pl-1 md:flex-col md:gap-1 md:border-t md:border-l-0 md:pt-3 md:pl-0">
            <Link
              href="/settings"
              aria-current={active === "/settings" ? "page" : active === "/settings/scout" || active === "/settings/rubrics" ? "location" : undefined}
              title="Settings"
              className={cn(buttonVariants({ variant: "ghost" }), "size-11 px-0 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-[current]:border-sidebar-border aria-[current]:bg-sidebar-accent aria-[current]:text-sidebar-primary md:w-full md:justify-start md:gap-2.5 md:px-2.5")}
            >
              <Settings aria-hidden="true" />
              <span className="sr-only md:not-sr-only">Settings</span>
            </Link>
            <Link
              href="/feedback"
              aria-current={active === "/feedback" ? "page" : undefined}
              title="Feedback"
              className={cn(buttonVariants({ variant: "ghost" }), "size-11 px-0 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-[current]:border-sidebar-border aria-[current]:bg-sidebar-accent aria-[current]:text-sidebar-primary md:w-full md:justify-start md:gap-2.5 md:px-2.5")}
            >
              <MessageSquarePlus aria-hidden="true" />
              <span className="sr-only md:not-sr-only">Feedback</span>
            </Link>
            <Link
              href="/changelog"
              aria-current={active === "/changelog" ? "page" : undefined}
              title="Changelog"
              className={cn(buttonVariants({ variant: "ghost" }), "size-11 px-0 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-[current]:border-sidebar-border aria-[current]:bg-sidebar-accent aria-[current]:text-sidebar-primary md:w-full md:justify-start md:gap-2.5 md:px-2.5")}
            >
              <History aria-hidden="true" />
              <span className="sr-only md:not-sr-only">Changelog</span>
            </Link>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main id="radar-main" tabIndex={-1} className={cn("min-w-0", viewport && "min-h-0 flex-1")}>
        {children}
      </main>
    </div>
  );
}
