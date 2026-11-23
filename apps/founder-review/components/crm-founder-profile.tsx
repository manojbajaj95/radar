import { ExternalLink } from "lucide-react";

import { MessageResponse } from "@/components/ai-elements/message";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { FounderRecord } from "@/lib/review";

type Field = { label: string; value: string | undefined; link?: boolean };

function ProfileFields({ fields }: { fields: Field[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
      {fields.filter(({ value }) => value).map(({ label, value, link }) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-[#53614f]">{label}</dt>
          <dd className="mt-1 break-words">
            {link ? (
              <a href={value} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 text-[#314936] underline underline-offset-3">
                <span className="min-w-0 break-all">{value?.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span>
                <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
              </a>
            ) : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CrmFounderProfile({ record }: { record: FounderRecord }) {
  const { personalDetails: person, companyDetails: company, sources = [] } = record;
  const personalFields = [
    { label: "Job title", value: person.jobTitle?.value },
    { label: "Founder role", value: person.founderRole?.value },
    { label: "LinkedIn", value: person.linkedInUrl?.value, link: true },
    { label: "GitHub", value: person.githubUrl?.value, link: true },
    { label: "X", value: person.xUrl?.value, link: true },
    { label: "Website", value: person.websiteUrl?.value, link: true },
  ];
  const sourcesById = new Map(sources.map((source) => [source.id, source]));

  return (
    <Card className="gap-0 rounded-xl bg-white py-0">
      <CardHeader className="border-b border-[#e2e5dc] px-5 py-5 sm:px-6">
        <h2 className="break-words text-xl font-semibold tracking-tight">{person.name.value || "Unnamed person"}</h2>
      </CardHeader>
      <CardContent className="space-y-6 px-5 py-5 sm:px-6">
        <section aria-labelledby="profile-personal">
          <h3 id="profile-personal" className="mb-3 font-semibold">Personal details</h3>
          {personalFields.some(({ value }) => value) ? <ProfileFields fields={personalFields} />
            : <p className="text-[#53614f]">No additional personal details recorded.</p>}
        </section>
        <section aria-labelledby="profile-company" className="border-t border-[#edf0e9] pt-5">
          <h3 id="profile-company" className="mb-3 font-semibold">Company details</h3>
          {company ? <ProfileFields fields={[
            { label: "Name", value: company.name.value },
            { label: "Industry", value: company.industry?.value },
            { label: "Website", value: company.websiteUrl?.value, link: true },
            { label: "LinkedIn", value: company.linkedInUrl?.value, link: true },
          ]} /> : <p className="text-[#53614f]">No company linked in Twenty.</p>}
        </section>
        <section aria-labelledby="profile-notes" className="border-t border-[#edf0e9] pt-5">
          <h3 id="profile-notes" className="mb-3 font-semibold">Notes</h3>
          {person.notes.length ? (
            <div className="space-y-2">
              {person.notes.map(({ value, sourceIds }, index) => {
                const source = sourcesById.get(sourceIds[0]);
                const title = source?.label || `Note ${index + 1}`;
                const heading = `# ${title}`;
                const body = value.startsWith(`${heading}\n`) ? value.slice(heading.length).trimStart() : value;
                return (
                  <details key={source?.id ?? index} open={index === 0} className="rounded-lg border border-[#e2e5dc]">
                    <summary className="cursor-pointer break-words px-3 py-2.5 font-medium focus-visible:-outline-offset-2 focus-visible:outline-2">{title}</summary>
                    {body !== title && (
                      <div className="min-w-0 border-t border-[#edf0e9] px-3 py-3 text-sm leading-relaxed break-words">
                        <MessageResponse mode="static">{body}</MessageResponse>
                      </div>
                    )}
                  </details>
                );
              })}
            </div>
          ) : <p className="text-[#53614f]">No notes recorded.</p>}
        </section>
      </CardContent>
    </Card>
  );
}
