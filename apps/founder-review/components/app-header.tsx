import Link from "next/link";

const sections = [
  { href: "/", label: "Founder Review" },
  { href: "/founders", label: "Founders" },
] as const;

export function AppHeader({ active }: { active: typeof sections[number]["href"] }) {
  return (
    <header className="shrink-0 border-b border-[#e2e5dc] bg-white">
      <div className="mx-auto flex min-h-14 max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-2 sm:px-8">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-[#2e4836] text-sm font-bold text-white">B</span>
          <span className="font-semibold tracking-tight">Boldcap</span>
        </div>
        <nav aria-label="Main navigation" className="flex items-center gap-1">
          {sections.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              aria-current={active === href ? "page" : undefined}
              className="rounded-md px-2.5 py-2 text-xs font-medium text-[#53614f] hover:bg-[#f3f5f0] focus-visible:outline-2 aria-[current=page]:bg-[#e6ede1] aria-[current=page]:text-[#314936] sm:px-3 sm:text-sm"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
