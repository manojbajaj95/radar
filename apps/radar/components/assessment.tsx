import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { actionLabels, type FounderProfile } from "@/lib/review";
import type { LegacyProfile } from "@/lib/chat";
import type { ReactNode } from "react";

function references(ids: string[], sourcePrefix?: string) {
  return sourcePrefix ? [...new Set(ids)].map((id) => <a key={id} href={`#${sourcePrefix}-${id}`} className="ml-1 text-xs font-medium text-primary underline underline-offset-2">[{id}]</a>) : null;
}

function legacyProfile(result: LegacyProfile): FounderProfile {
  const { brief } = result;
  return {
    personalDetails: { name: { value: typeof result.founder === "string" ? result.founder : result.founder.name, sourceIds: [] }, identityMatch: brief.identity, notes: [] },
    companyDetails: result.company ? { name: { value: typeof result.company === "string" ? result.company : result.company.name, sourceIds: [] } } : null,
    aiAssessment: {
      summary: [brief.journey, brief.founderAssessment, brief.opportunityContext].join(" "),
      highlights: brief.highlights.map(({ date, detail, sourceIds }) => ({ value: date ? `${date} · ${detail}` : detail, sourceIds })),
      lows: brief.gaps.map((detail) => ({ kind: "evidence_gap", detail, sourceIds: [] })),
      recommendation: { action: brief.recommendation, reason: brief.reason, sourceIds: brief.reasonSourceIds, nextStep: brief.nextStep },
    },
    sources: result.sources,
  };
}

function Details({ rows, cite }: {
  rows: [string, { value: string; sourceIds: string[] } | undefined][];
  cite: (ids: string[]) => ReactNode;
}) {
  return (
    <dl className="mt-1 space-y-1">
      {rows.flatMap(([label, entry]) => entry ? [
        <div key={label} className="break-words">
          <dt className="inline font-medium">{label} · </dt>
          <dd className="inline">{entry.value}{cite(entry.sourceIds)}</dd>
        </div>,
      ] : [])}
    </dl>
  );
}

export function Assessment({ result, sourcePrefix, renderCitations }: {
  result: FounderProfile | LegacyProfile;
  sourcePrefix?: string;
  renderCitations?: (ids: string[]) => ReactNode;
}) {
  const { personalDetails, companyDetails, aiAssessment, sources } = "personalDetails" in result ? result : legacyProfile(result);
  const { summary, highlights, careerPeaks, lows, recommendation } = aiAssessment;
  const cite = renderCitations ?? ((ids: string[]) => references(ids, sourcePrefix));
  return (
    <Card className="rounded-xl bg-card [overflow-wrap:anywhere]">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="font-heading text-xl tracking-tight">{personalDetails.name.value}{cite(personalDetails.name.sourceIds)}</CardTitle>
            {companyDetails && <CardDescription className="mt-1">{companyDetails.name.value}{cite(companyDetails.name.sourceIds)}</CardDescription>}
          </div>
          <Badge className="rounded-full bg-accent px-3 text-accent-foreground">{actionLabels[recommendation.action]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-6 text-sm leading-relaxed">
        <section className="border-b border-border pb-4">
          <h3 className="font-semibold">AI recommendation</h3>
          <p className="mt-1">{recommendation.reason}{cite(recommendation.sourceIds)}</p>
          <p className="mt-2"><strong>Next step</strong> · {recommendation.nextStep}</p>
        </section>
        <section>
          <h3 className="font-semibold">Summary</h3>
          <p className="mt-1">{summary}{cite(aiAssessment.summarySourceIds ?? [])}</p>
        </section>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-4">
          <section>
            <h3 className="font-semibold">Personal details</h3>
            <Details cite={cite} rows={[
              ["Job title", personalDetails.jobTitle], ["Founder role", personalDetails.founderRole],
              ["LinkedIn", personalDetails.linkedInUrl], ["GitHub", personalDetails.githubUrl],
              ["X", personalDetails.xUrl], ["Website", personalDetails.websiteUrl],
            ]} />
            {personalDetails.notes.length > 0 && <>
              <h4 className="mt-3 font-medium">Personal notes</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {personalDetails.notes.map((note, index) => <li key={index}>{note.value}{cite(note.sourceIds)}</li>)}
              </ul>
            </>}
          </section>
          {companyDetails && <section>
            <h3 className="font-semibold">Company details</h3>
            <Details cite={cite} rows={[
              ["Name", companyDetails.name], ["Website", companyDetails.websiteUrl],
              ["LinkedIn", companyDetails.linkedInUrl], ["Industry", companyDetails.industry],
            ]} />
          </section>}
        </div>
        {highlights.length > 0 && <section>
          <h3 className="font-semibold">Highlights</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {highlights.map((item, index) => <li key={index}>{item.value}{cite(item.sourceIds)}</li>)}
          </ul>
        </section>}
        {careerPeaks && careerPeaks.length > 0 && <section>
          <h3 className="font-semibold">Career peaks</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {careerPeaks.map((item, index) => <li key={index}>{item.value}{cite(item.sourceIds)}</li>)}
          </ul>
        </section>}
        {lows.length > 0 && <section>
          <h3 className="font-semibold">Lows</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {lows.map((low, index) => <li key={index}><strong>{low.kind === "risk" ? "Risk" : "Evidence gap"}</strong> · {low.detail}{cite(low.sourceIds)}</li>)}
          </ul>
        </section>}
        {sourcePrefix && sources.length > 0 && (
          <section className="border-t border-border pt-4">
            <h3 className="font-semibold">Sources</h3>
            <ul className="mt-2 space-y-2">
              {sources.map((source) => (
                <li key={source.id} id={`${sourcePrefix}-${source.id}`} className="scroll-mt-5 rounded-sm target:bg-accent">
                  <span className="mr-1.5 text-xs text-muted-foreground">[{source.id}]</span>
                  {source.url ? <a className="underline underline-offset-2" href={source.url} target="_blank" rel="noreferrer">{source.label || source.url}</a> : source.label}
                  {source.excerpt && <p className="mt-0.5 line-clamp-3 text-xs text-muted-foreground">{source.excerpt}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
