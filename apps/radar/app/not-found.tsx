import Link from "next/link";

import { AccessPage } from "@/components/access-page";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <AccessPage title="Page not found">
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Check the address or return to Radar.</p>
      <Link href="/" className={buttonVariants({ className: "mt-5 min-h-11" })}>Back to Radar</Link>
    </AccessPage>
  );
}
