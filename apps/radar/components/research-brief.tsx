import type { ResearchBrief as Brief } from "@boldcap/domain/research-brief";
import type { ReactNode } from "react";
import { actionLabels, type Source } from "@/lib/review";

export function researchBriefSourceIds(brief: Brief) {
  return [
    ...brief.recommendation.sourceIds,
    ...[...brief.profileSummary, ...brief.strengths, ...brief.concerns].flatMap(({ sourceIds }) => sourceIds),
  ];
}

export function ResearchBrief({ brief, sources = [], renderCitations }: {
  brief: Brief;
  sources?: Source[];
  renderCitations?: (ids: string[]) => ReactNode;
}) {
  const revisitTrigger = brief.recommendation.revisitTrigger?.replace(/^revisit when\b[\s:,]+/i, "");
  const byId = new Map(sources.map((source) => [source.id, source]));
  const sourcesFor = (ids: string[]) => [...new Set(ids)].flatMap((id) => {
    const source = byId.get(id);
    if (!source?.url) return [];
    return [<a key={id} href={source.url} target="_blank" rel="noreferrer"
      className="rounded-sm text-primary underline decoration-primary/50 underline-offset-4 hover:decoration-primary focus-visible:outline-2 focus-visible:outline-ring">{source.label}</a>];
  });
  const evidence = (ids: string[]) => {
    if (renderCitations) return renderCitations(ids);
    const links = sourcesFor(ids);
    return links.length ? <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">{links}</span> : null;
  };

  return (
    <div className="space-y-6 leading-relaxed [overflow-wrap:anywhere]">
      <header className="border-b border-border pb-4">
        <h2 className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-heading text-3xl">
          {actionLabels[brief.recommendation.action]}
          <span className="font-sans text-xs font-medium text-muted-foreground">AI recommendation</span>
        </h2>
        <p className="mt-2 text-sm">{brief.recommendation.reason}{renderCitations && evidence(brief.recommendation.sourceIds)}</p>
        {!renderCitations && evidence(brief.recommendation.sourceIds)}
        {brief.recommendation.action === "WATCH" && revisitTrigger && (
          <p className="mt-3 text-sm"><strong>Revisit when</strong> {revisitTrigger}</p>
        )}
      </header>
      <section>
        <h3 className="font-heading text-xl">Profile summary</h3>
        {brief.profileSummary.length ? (
          <ul className="mt-2 list-disc space-y-2 pl-4 text-sm marker:text-muted-foreground">
            {brief.profileSummary.map(({ text, sourceIds }, i) => <li key={i}>{text}{evidence(sourceIds)}</li>)}
          </ul>
        ) : <p className="mt-1 text-sm text-muted-foreground">There wasn’t enough cited evidence for a profile summary.</p>}
      </section>
      {[
        { title: "Why we’re interested", items: brief.strengths },
        { title: "Why we’d hesitate", items: brief.concerns },
      ].map(({ title, items }) => (
        <section key={title}>
          <h3 className="font-heading text-xl">{title}</h3>
          {items.length ? (
            <ul className="mt-2 divide-y divide-border text-sm">
              {items.map(({ observation, read, sourceIds }, i) => (
                <li key={i} className="py-3 first:pt-0 last:pb-0">
                  <p className="font-medium">{observation}{renderCitations && evidence(sourceIds)}</p>
                  <p className="mt-0.5 text-muted-foreground">{read}</p>
                  {!renderCitations && evidence(sourceIds)}
                </li>
              ))}
            </ul>
          ) : <p className="mt-1 text-sm text-muted-foreground">No supported findings.</p>}
        </section>
      ))}
      {[
        { title: "What’s unclear", items: brief.unknowns },
        { title: "What to ask next", items: brief.nextQuestions },
      ].map(({ title, items }) => items.length > 0 && (
        <section key={title}>
          <h3 className="font-heading text-xl">{title}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {items.map((item, i) => <li key={i}>{item}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
