import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { actionLabels, type FounderProfile, type PreviewRecord } from "@/lib/review";
import type { LegacyProfile } from "@/lib/chat";

function references(ids: string[], sourcePrefix: string) {
  return [...new Set(ids)].map((id) => <a key={id} href={`#${sourcePrefix}-${id}`} className="ml-1 text-xs font-medium text-[#46634d] underline underline-offset-2">[{id}]</a>);
}

export function Target({ label, target, sourcePrefix }: { label: string; target: PreviewRecord; sourcePrefix: string }) {
  return (
    <li className="rounded-lg border border-[#e5e9e0] bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{label} · {target.name}</span>
        <Badge variant="outline">{target.operation}</Badge>
      </div>
      {target.fields.length > 0 && (
        <dl className="mt-2 space-y-1 text-sm">
          {target.fields.map((field) => (
            <div key={field.label} className="flex flex-wrap gap-x-2">
              <dt className="text-[#5b6659]">{field.label}</dt>
              <dd className="min-w-0 break-all">{field.value}{field.sourceId && references([field.sourceId], sourcePrefix)}</dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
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

function Details({ rows, sourcePrefix }: {
  rows: [string, { value: string; sourceIds: string[] } | undefined][];
  sourcePrefix: string;
}) {
  return (
    <dl className="mt-1 space-y-1">
      {rows.flatMap(([label, entry]) => entry ? [
        <div key={label} className="break-words">
          <dt className="inline font-medium">{label} · </dt>
          <dd className="inline">{entry.value}{references(entry.sourceIds, sourcePrefix)}</dd>
        </div>,
      ] : [])}
    </dl>
  );
}

export function Assessment({ result, sourcePrefix }: { result: FounderProfile | LegacyProfile; sourcePrefix: string }) {
  const { personalDetails, companyDetails, aiAssessment, sources } = "personalDetails" in result ? result : legacyProfile(result);
  const { summary, highlights, careerPeaks, lows, recommendation } = aiAssessment;
  return (
    <Card className="rounded-2xl bg-white">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-xl tracking-tight">{personalDetails.name.value}{references(personalDetails.name.sourceIds, sourcePrefix)}</CardTitle>
            {companyDetails && <CardDescription className="mt-1">{companyDetails.name.value}{references(companyDetails.name.sourceIds, sourcePrefix)}</CardDescription>}
          </div>
          <Badge className="rounded-full bg-[#e6ede1] px-3 text-[#314936]">{actionLabels[recommendation.action]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-6 text-sm leading-relaxed">
        <section className="rounded-xl bg-[#eef3eb] p-4">
          <h3 className="font-semibold">Recommendation</h3>
          <p className="mt-1">{recommendation.reason}{references(recommendation.sourceIds, sourcePrefix)}</p>
          <p className="mt-2"><strong>Next step</strong> · {recommendation.nextStep}</p>
        </section>
        <section>
          <h3 className="font-semibold">Summary</h3>
          <p className="mt-1">{summary}</p>
        </section>
        <div className="grid gap-4 sm:grid-cols-2">
          <section>
            <h3 className="font-semibold">Personal details</h3>
            <Details sourcePrefix={sourcePrefix} rows={[
              ["Job title", personalDetails.jobTitle], ["Founder role", personalDetails.founderRole],
              ["LinkedIn", personalDetails.linkedInUrl], ["GitHub", personalDetails.githubUrl],
              ["X", personalDetails.xUrl], ["Website", personalDetails.websiteUrl],
            ]} />
            {personalDetails.notes.length > 0 && <>
              <h4 className="mt-3 font-medium">Personal notes</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {personalDetails.notes.map((note, index) => <li key={index}>{note.value}{references(note.sourceIds, sourcePrefix)}</li>)}
              </ul>
            </>}
          </section>
          {companyDetails && <section>
            <h3 className="font-semibold">Company details</h3>
            <Details sourcePrefix={sourcePrefix} rows={[
              ["Name", companyDetails.name], ["Website", companyDetails.websiteUrl],
              ["LinkedIn", companyDetails.linkedInUrl], ["Industry", companyDetails.industry],
            ]} />
          </section>}
        </div>
        {highlights.length > 0 && <section>
          <h3 className="font-semibold">Highlights</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {highlights.map((item, index) => <li key={index}>{item.value}{references(item.sourceIds, sourcePrefix)}</li>)}
          </ul>
        </section>}
        {careerPeaks && careerPeaks.length > 0 && <section>
          <h3 className="font-semibold">Career peaks</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {careerPeaks.map((item, index) => <li key={index}>{item.value}{references(item.sourceIds, sourcePrefix)}</li>)}
          </ul>
        </section>}
        {lows.length > 0 && <section>
          <h3 className="font-semibold">Lows</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {lows.map((low, index) => <li key={index}><strong>{low.kind === "risk" ? "Risk" : "Evidence gap"}</strong> · {low.detail}{references(low.sourceIds, sourcePrefix)}</li>)}
          </ul>
        </section>}
        {sources.length > 0 && (
          <section className="border-t border-[#e5e9e0] pt-4">
            <h3 className="font-semibold">Sources</h3>
            <ul className="mt-2 space-y-2">
              {sources.map((source) => (
                <li key={source.id} id={`${sourcePrefix}-${source.id}`} className="scroll-mt-5 rounded-sm target:bg-[#eef3eb]">
                  <span className="mr-1.5 text-xs text-[#5b6659]">[{source.id}]</span>
                  {source.url ? <a className="underline underline-offset-2" href={source.url} target="_blank" rel="noreferrer">{source.label || source.url}</a> : source.label}
                  {source.excerpt && <p className="mt-0.5 line-clamp-3 text-xs text-[#5b6659]">{source.excerpt}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
