import type { PersonStatus } from "@boldcap/domain/person";
import type { PersonProfile } from "@boldcap/ingestion/people";
import { scoutSourceName } from "@boldcap/scout/source-catalog";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Assessment } from "@/components/assessment";
import { actionLabels, founderProfileSchema } from "@/lib/review";

const statusLabels: Record<PersonStatus, string> = { new: "New", watch: "Watch", meet: "Meet", pass: "Pass" };
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const profileLabels: Record<string, string> = {
  github: "GitHub", linkedin: "LinkedIn", orcid: "ORCID", x: "X",
  gitlab: "GitLab", arxiv: "arXiv", dblp: "DBLP", openreview: "OpenReview",
};

function formatLabel(value: string) {
  return value.replaceAll("-", " ").replace(/^./, (first) => first.toUpperCase());
}

function ProfileLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2"
    >
      {children} <ArrowUpRight aria-hidden="true" className="inline size-3.5 align-text-bottom" />
    </a>
  );
}

function EvidenceLinks({ urls }: { urls: string[] }) {
  if (!urls.length) return null;
  return (
    <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs">
      {[...new Set(urls)].map((url, index, links) => (
        <li key={url}>
          <ProfileLink href={url}>{links.length > 1 ? `Evidence ${index + 1}` : "Evidence"}</ProfileLink>
        </li>
      ))}
    </ul>
  );
}

function ProfileDate({ value }: { value: string }) {
  return <time dateTime={value}>{dateFormat.format(new Date(value))}</time>;
}

export function PersonStatusBadge({ status }: { status: PersonStatus }) {
  return <Badge variant={status === "meet" ? "default" : "outline"}>{statusLabels[status]}</Badge>;
}

export function PersonProfileDetails({ profile }: { profile: PersonProfile }) {
  const reviews = profile.reviews.flatMap((review) => {
    const parsed = founderProfileSchema.safeParse(JSON.parse(review.profileJson));
    return parsed.success ? [{ ...review, profile: parsed.data }] : [];
  });
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <PersonStatusBadge status={profile.status} />
        <span>Added <ProfileDate value={profile.createdAt} /></span>
        {profile.updatedAt !== profile.createdAt && <span>Updated <ProfileDate value={profile.updatedAt} /></span>}
      </div>
      {profile.aliases.length > 0 && (
        <p className="mt-3 text-sm break-words text-muted-foreground">Aliases · {profile.aliases.join(", ")}</p>
      )}
      {profile.summary && <p className="mt-5 max-w-prose leading-relaxed break-words whitespace-pre-wrap">{profile.summary}</p>}

      <div className="mt-6 space-y-6 border-t border-border pt-5">
        <section>
          <h3 className="font-heading text-xl">Scout evidence</h3>
          {profile.signals.length ? (
            <ul className="mt-2 divide-y divide-border">
              {profile.signals.map((signal) => (
                <li key={signal.url} className="py-3 text-sm break-words">
                  <ProfileLink href={signal.url}>{signal.title}</ProfileLink>
                  <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{scoutSourceName(signal.source)}</span>
                    {signal.occurredAt && <span>Signal date <ProfileDate value={signal.occurredAt} /></span>}
                    <span>First linked <ProfileDate value={signal.firstLinkedAt} /></span>
                  </p>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-muted-foreground">No Scout signals are linked to this person.</p>}
        </section>

        {profile.links.length > 0 && (
          <section>
            <h3 className="font-heading text-xl">Public profiles</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {profile.links.map((link, index) => (
                <li key={`${link.kind}-${link.url}-${index}`} className="break-words">
                  <ProfileLink href={link.url}>{link.label ?? profileLabels[link.kind] ?? formatLabel(link.kind)}</ProfileLink>
                  <EvidenceLinks urls={link.evidenceUrls} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {profile.identifiers.length > 0 && (
          <section>
            <h3 className="font-heading text-xl">Matched identifiers</h3>
            <dl className="mt-2 space-y-2 text-sm">
              {profile.identifiers.map((identifier) => (
                <div key={`${identifier.kind}-${identifier.value}`} className="flex flex-wrap gap-x-2 gap-y-1 break-words">
                  <dt className="text-muted-foreground">{profileLabels[identifier.kind] ?? formatLabel(identifier.kind)}</dt>
                  <dd className="min-w-0"><ProfileLink href={identifier.evidenceUrl}>{identifier.value}</ProfileLink></dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {profile.education.length > 0 && (
          <section>
            <h3 className="font-heading text-xl">Education</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {profile.education.map((education, index) => (
                <li key={`${education.institution}-${index}`} className="break-words">
                  <p>{education.institution}</p>
                  <p className="text-muted-foreground">
                    {[education.degree, education.fieldOfStudy, education.startYear, education.endYear,
                      education.status !== "unknown" ? formatLabel(education.status) : undefined].filter(Boolean).join(" · ")}
                  </p>
                  <EvidenceLinks urls={education.evidenceUrls} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {profile.companyAffiliations.length > 0 && (
          <section>
            <h3 className="font-heading text-xl">Company affiliations</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {profile.companyAffiliations.map((affiliation, index) => (
                <li key={`${affiliation.companyId}-${index}`} className="break-words">
                  <p>{affiliation.title ?? "Affiliation"}</p>
                  <p className="text-muted-foreground">
                    {[`Company ID ${affiliation.companyId}`, affiliation.startYear, affiliation.endYear,
                      affiliation.status !== "unknown" ? formatLabel(affiliation.status) : undefined].filter(Boolean).join(" · ")}
                  </p>
                  <EvidenceLinks urls={affiliation.evidenceUrls} />
                </li>
              ))}
            </ul>
          </section>
        )}

        {profile.notes && (
          <section>
            <h3 className="font-heading text-xl">Notes</h3>
            <p className="mt-2 max-w-prose text-sm leading-relaxed break-words whitespace-pre-wrap">{profile.notes}</p>
          </section>
        )}

        {reviews.length > 0 && (
          <section>
            <h3 className="font-heading text-xl">Founder reviews</h3>
            <ul className="mt-2 divide-y divide-border">
              {reviews.map((review) => (
                <li key={review.id} className="py-2">
                  <details id={`review-${review.id}`}>
                    <summary className="min-h-11 cursor-pointer rounded-sm py-2 text-sm focus-visible:outline-2">
                      AI recommendation · {actionLabels[review.profile.aiAssessment.recommendation.action]} <span className="text-muted-foreground">· Saved <ProfileDate value={review.approvedAt} /></span>
                    </summary>
                    <p className="mb-2 text-xs text-muted-foreground">Reviewed <ProfileDate value={review.reviewedAt} /> · {review.approvedBy}</p>
                    <Assessment result={review.profile} sourcePrefix={`review-${review.id}`} />
                  </details>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
