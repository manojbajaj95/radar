import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";

import { RadarShell } from "@/components/radar-shell";
import { buttonVariants } from "@/components/ui/button";
import { radarPasswordMaxLength, radarPasswordMinLength } from "@/lib/server/auth";
import { listRadarAccounts } from "@/lib/server/radar-accounts";
import { assertLocalRadarPage } from "@/lib/server/radar-database";
import { cn } from "@/lib/utils";

import { AccountList } from "./account-list";

export const metadata: Metadata = { title: "Accounts · Boldcap Radar" };

export default async function AccountsPage() {
  await assertLocalRadarPage();
  const data = await listRadarAccounts(await headers());
  if (!data) notFound();

  return (
    <RadarShell active="/settings">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <Link href="/settings" className={cn(buttonVariants({ variant: "ghost" }), "-ml-2.5 mb-2 min-h-11 text-muted-foreground")}>
          <ArrowLeft aria-hidden="true" /> Settings
        </Link>
        <AccountList {...data} minPasswordLength={radarPasswordMinLength} maxPasswordLength={radarPasswordMaxLength} />
      </div>
    </RadarShell>
  );
}
