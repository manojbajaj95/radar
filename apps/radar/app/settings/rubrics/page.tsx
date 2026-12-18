import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { RadarShell } from "@/components/radar-shell";
import { buttonVariants } from "@/components/ui/button";
import { assertLocalRadarPage } from "@/lib/server/radar-database";
import { founderReviewSkill } from "@/lib/server/research-instructions";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Evaluation rubrics · Boldcap Radar" };

type Block =
  | { kind: "h1" | "h2" | "h3" | "p"; text: string }
  | { kind: "ol" | "ul"; items: string[] };

function parseMarkdown(markdown: string): Block[] {
  const blocks: Block[] = [];
  const paragraph: string[] = [];
  let list: { kind: "ol" | "ul"; items: string[] } | null = null;

  function flushParagraph() {
    if (!paragraph.length) return;
    blocks.push({ kind: "p", text: paragraph.join(" ") });
    paragraph.length = 0;
  }

  function flushList() {
    if (!list) return;
    blocks.push(list);
    list = null;
  }

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      blocks.push({ kind: level === 1 ? "h1" : level === 2 ? "h2" : "h3", text: heading[2] });
      continue;
    }
    const ordered = line.match(/^\d+\.\s+(.+)$/);
    if (ordered) {
      flushParagraph();
      if (list?.kind !== "ol") {
        flushList();
        list = { kind: "ol", items: [] };
      }
      list.items.push(ordered[1]);
      continue;
    }
    const unordered = line.match(/^-\s+(.+)$/);
    if (unordered) {
      flushParagraph();
      if (list?.kind !== "ul") {
        flushList();
        list = { kind: "ul", items: [] };
      }
      list.items.push(unordered[1]);
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={index} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

export default async function EvaluationRubricsPage() {
  await assertLocalRadarPage();
  const skill = await founderReviewSkill();
  const blocks = parseMarkdown(skill.body);

  return (
    <RadarShell active="/settings/rubrics">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-8 md:py-12 lg:px-12">
        <Link href="/settings" className={cn(buttonVariants({ variant: "ghost" }), "-ml-2.5 mb-2 min-h-11 text-muted-foreground")}>
          <ArrowLeft aria-hidden="true" /> Settings
        </Link>
        <h1 className="font-heading text-4xl tracking-tight sm:text-5xl">Evaluation rubrics</h1>
        <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
          Active instructions loaded from <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">apps/radar/skills/founder-review/SKILL.md</code> for Radar Chat and background AI reviews.
        </p>

        <article className="mt-8 rounded-xl border border-border bg-card p-5 sm:p-7">
          {skill.description && (
            <p className="mb-5 border-b border-border pb-4 text-sm leading-relaxed text-muted-foreground">
              {skill.description}
            </p>
          )}
          <div className="max-w-[72ch] space-y-4 text-sm leading-relaxed text-muted-foreground">
            {blocks.map((block, index) => {
              if (block.kind === "h1") {
                return <h2 key={index} className="font-heading text-2xl text-foreground">{block.text}</h2>;
              }
              if (block.kind === "h2") {
                return <h3 key={index} className="pt-3 font-heading text-xl text-foreground">{block.text}</h3>;
              }
              if (block.kind === "h3") {
                return <h4 key={index} className="pt-2 font-heading text-lg text-foreground">{block.text}</h4>;
              }
              if ("items" in block) {
                const Tag = block.kind;
                return (
                  <Tag key={index} className={block.kind === "ol" ? "list-decimal space-y-2 pl-5" : "list-disc space-y-2 pl-5"}>
                    {block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}
                  </Tag>
                );
              }
              return <p key={index}>{renderInline(block.text)}</p>;
            })}
          </div>
        </article>
      </div>
    </RadarShell>
  );
}
