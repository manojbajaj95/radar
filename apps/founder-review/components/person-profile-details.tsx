import type { PersonLink, PersonStatus } from "@boldcap/domain/person";
import type { PersonProfile } from "@boldcap/ingestion/people";
import { personIdentifierUrl, publicPersonIdentifier } from "@boldcap/ingestion/person-research";
import { scoutSourceName } from "@boldcap/scout/source-catalog";
import { ArrowUpRight, Globe } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Assessment } from "@/components/assessment";
import { ProfileCitations, profileCitationNumbers, sourceUrls } from "@/components/profile-citations";
import { ResearchBrief, researchBriefSourceIds } from "@/components/research-brief";
import { profileLogoPaths } from "@/lib/profile-logo-paths";
import { actionLabels, founderProfileSchema, type Source } from "@/lib/review";

export const personStatusLabels: Record<PersonStatus, string> = { new: "New", watch: "Watch", meet: "Meet", pass: "Pass" };
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const profileLabels: Record<PersonLink["kind"], string> = {
  github: "GitHub", linkedin: "LinkedIn", orcid: "ORCID", x: "X",
  gitlab: "GitLab", arxiv: "arXiv", dblp: "DBLP", openreview: "OpenReview",
  "google-scholar": "Google Scholar", "semantic-scholar": "Semantic Scholar", "hugging-face": "Hugging Face",
  researchgate: "ResearchGate", crunchbase: "Crunchbase", "personal-website": "Website",
  "university-profile": "University profile", other: "Other profile",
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

function ProfileLogo({ kind }: { kind: PersonLink["kind"] }) {
  const path = profileLogoPaths[kind];
  if (path) return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 fill-current"><path d={path} /></svg>;
  if (kind === "openreview") {
    // The OpenReview web app's public brand asset.
    return <img src="/openreview-logo.png" alt="" width={16} height={16} className="size-4 shrink-0 rounded-xs" />;
  }
  return <Globe aria-hidden="true" className="size-4 shrink-0" />;
}

function ProfileDate({ value }: { value: string }) {
  return <time dateTime={value}>{dateFormat.format(new Date(value))}</time>;
}

export function PersonStatusBadge({ status }: { status: PersonStatus }) {
  return <Badge variant={status === "meet" ? "default" : "outline"}>{personStatusLabels[status]}</Badge>;
}

function publicLinks(profile: PersonProfile) {
  const links = new Map<string, PersonLink>();
  for (const link of profile.links) {
    const identifier = publicPersonIdentifier(link.url);
    const key = identifier ? personIdentifierUrl(identifier.kind, identifier.value) ?? link.url : link.url;
    links.set(key, { ...link, kind: identifier?.kind ?? link.kind });
  }
  for (const { kind, value } of profile.identifiers) {
    if (kind !== "github" && kind !== "linkedin" && kind !== "orcid" && kind !== "hugging-face") continue;
    const url = personIdentifierUrl(kind, value);
    if (url && !links.has(url)) links.set(url, { kind, url, evidenceUrls: [] });
  }
  return [...links.values()];
}

function PersonEvidences({ profile, reviews, citationNumbers }: {
  profile: PersonProfile;
  reviews: { sources: Source[]; label: string }[];
  citationNumbers: ReadonlyMap<string, number>;
}) {
  const evidence = new Map<string, {
    url?: string; label?: string; signal?: PersonProfile["signals"][number]; contexts: Set<string>; excerpts: Set<string>;
  }>();
  function add(context: string, item: { url?: string; label?: string; excerpt?: string; signal?: PersonProfile["signals"][number] }) {
    const key = item.url ?? `text:${item.label ?? ""}\n${item.excerpt ?? ""}`;
    const entry = evidence.get(key) ?? { url: item.url, contexts: new Set<string>(), excerpts: new Set<string>() };
    entry.contexts.add(context);
    if (item.excerpt) entry.excerpts.add(item.excerpt);
    entry.label = item.signal?.title || entry.label || item.label;
    entry.signal = item.signal ?? entry.signal;
    evidence.set(key, entry);
  }
  for (const url of profile.summaryEvidence?.evidenceUrls ?? []) add("About", { url });
  for (const { kind, evidenceUrls } of profile.links) {
    for (const url of evidenceUrls) add(profileLabels[kind], { url });
  }
  for (const { evidenceUrl } of profile.identifiers) add("Public profiles", { url: evidenceUrl });
  for (const url of profile.identityEvidence?.evidenceUrls ?? []) add("Public profiles", { url });
  for (const { organizationName, title, evidenceUrls } of profile.companyAffiliations) {
    for (const url of evidenceUrls) add(organizationName || title || "Work", { url });
  }
  for (const { institution, evidenceUrls } of profile.education) {
    for (const url of evidenceUrls) add(institution, { url });
  }
  for (const { citations } of profile.enrichmentFindings) {
    for (const { url, title } of citations) add("Public research", { url, label: title ?? undefined });
  }
  for (const review of reviews) {
    for (const source of review.sources) add(review.label, { ...source, url: source.url && /^https?:\/\//i.test(source.url) ? source.url : undefined });
  }
  for (const signal of profile.signals) add(scoutSourceName(signal.source), { url: signal.url, signal });

  if (!evidence.size) return null;
  return (
    <details className="rounded-lg border border-border bg-card">
      <summary className="min-h-11 cursor-pointer rounded-lg px-4 py-3 text-sm font-medium focus-visible:outline-2">
        Evidences <span className="ml-1 font-normal text-muted-foreground">({evidence.size})</span>
      </summary>
      <ul className="divide-y divide-border border-t border-border px-4">
        {[...evidence].map(([key, { url, label, excerpts, signal, contexts }]) => (
          <li key={key} className="break-words py-3 text-sm">
            {url ? <ProfileLink href={url}>{citationNumbers.has(url) && `[${citationNumbers.get(url)}] `}{label || url}</ProfileLink>
              : <p className="font-medium">{label || "Source"}</p>}
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{[...contexts].join(" · ")}</span>
              {signal?.occurredAt && <span>Signal date <ProfileDate value={signal.occurredAt} /></span>}
              {signal && <span>First linked <ProfileDate value={signal.firstLinkedAt} /></span>}
            </p>
            {[...excerpts].map((excerpt) => <p key={excerpt} className="mt-1 text-xs leading-relaxed text-muted-foreground">{excerpt}</p>)}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function PersonProfileDetails({ profile, inChat = false }: { profile: PersonProfile; inChat?: boolean }) {
  const currentBrief = profile.researchBrief;
  const briefLabel = inChat ? "Research brief" : "Latest research brief";
  const links = publicLinks(profile);
  const reviews = profile.reviews.flatMap((review) => {
    if (review.id === currentBrief?.reviewId) return [];
    const parsed = founderProfileSchema.safeParse(JSON.parse(review.profileJson));
    return parsed.success ? [{ ...review, profile: parsed.data }] : [];
  });
  const citationNumbers = profileCitationNumbers(inChat ? [] : [
    ...(profile.summaryEvidence?.evidenceUrls ?? []),
    ...profile.companyAffiliations.flatMap(({ evidenceUrls }) => evidenceUrls),
    ...profile.education.flatMap(({ evidenceUrls }) => evidenceUrls),
    ...(currentBrief ? sourceUrls(currentBrief.sources, researchBriefSourceIds(currentBrief)) : []),
    ...reviews.flatMap(({ profile: review }) =>
      sourceUrls(review.sources, review.researchBrief ? researchBriefSourceIds(review.researchBrief) : review.sources.map(({ id }) => id))),
  ]);
  const cite = (urls: string[]) => <ProfileCitations urls={urls} numbers={citationNumbers} />;
  const citeReview = (sources: Source[]) => inChat ? undefined : (ids: string[]) => cite(sourceUrls(sources, ids));
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
          <PersonStatusBadge status={profile.status} />
          {profile.identifiers.length === 0 && <Badge variant="outline">Identity unverified</Badge>}
          <span>Added <ProfileDate value={profile.createdAt} /></span>
          {profile.updatedAt !== profile.createdAt && <span>Updated <ProfileDate value={profile.updatedAt} /></span>}
        </div>
        {!inChat && (
          <Link href={`/chat?person=${encodeURIComponent(profile.id)}`} className={buttonVariants({ size: "lg", className: "min-h-11" })}>
            Research this person
          </Link>
        )}
      </div>
      {profile.aliases.length > 0 && (
        <p className="mt-3 text-sm break-words text-muted-foreground">Aliases · {profile.aliases.join(", ")}</p>
      )}
      {links.length > 0 && (
        <section className="mt-5">
          <h3 className="text-sm font-medium text-muted-foreground">Public profiles</h3>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {links.map(({ kind, url, label }) => (
              <li key={url} className="min-w-0">
                <a href={url} target="_blank" rel="noreferrer"
                  className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-primary hover:bg-accent focus-visible:outline-2"
                >
                  <ProfileLogo kind={kind} />
                  <span className="min-w-0 break-words">{label ?? profileLabels[kind]}</span>
                  <ArrowUpRight aria-hidden="true" className="size-3 shrink-0 opacity-65" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {profile.summary && (
        <section className="mt-5">
          <h3 className="text-sm font-medium text-muted-foreground">About</h3>
          <p className="mt-1 max-w-prose leading-relaxed break-words whitespace-pre-wrap">
            {profile.summary}{cite(profile.summaryEvidence?.evidenceUrls ?? [])}
          </p>
        </section>
      )}

      {(profile.companyAffiliations.length > 0 || profile.education.length > 0) && (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {profile.companyAffiliations.length > 0 && (
            <section className="min-w-0 rounded-lg border border-border bg-card p-4">
              <h3 className="font-heading text-xl">Work</h3>
              <ul className="mt-2 space-y-3 text-sm">
                {profile.companyAffiliations.map((affiliation, index) => (
                  <li key={`${affiliation.companyId ?? affiliation.organizationName}-${index}`} className="break-words">
                    <p className="font-medium">{affiliation.title ?? affiliation.organizationName ?? "Affiliation"}{cite(affiliation.evidenceUrls)}</p>
                    <p className="text-muted-foreground">
                      {[
                        affiliation.title ? affiliation.organizationName : undefined,
                        !affiliation.organizationName && affiliation.companyId ? `Company ID ${affiliation.companyId}` : undefined,
                        [affiliation.startYear, affiliation.endYear].filter(Boolean).join("–"),
                        affiliation.status !== "unknown" ? formatLabel(affiliation.status) : undefined,
                      ].filter(Boolean).join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {profile.education.length > 0 && (
            <section className="min-w-0 rounded-lg border border-border bg-card p-4">
              <h3 className="font-heading text-xl">Education</h3>
              <ul className="mt-2 space-y-3 text-sm">
                {profile.education.map((education, index) => (
                  <li key={`${education.institution}-${index}`} className="break-words">
                    <p className="font-medium">{education.institution}{cite(education.evidenceUrls)}</p>
                    <p className="text-muted-foreground">
                      {[education.degree, education.fieldOfStudy, [education.startYear, education.endYear].filter(Boolean).join("–"),
                        education.status !== "unknown" ? formatLabel(education.status) : undefined].filter(Boolean).join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <div className="mt-6 space-y-6 border-t border-border pt-5 empty:hidden">
        {currentBrief && (
          <section id={`review-${currentBrief.reviewId}`} aria-label={briefLabel}>
            <p className="mb-2 text-xs text-muted-foreground">
              Research brief · Reviewed <ProfileDate value={currentBrief.reviewedAt} /> · Saved <ProfileDate value={currentBrief.savedAt} /> · {currentBrief.approvedBy}
            </p>
            <ResearchBrief brief={currentBrief} renderCitations={citeReview(currentBrief.sources)} />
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
                    {review.profile.researchBrief
                      ? <ResearchBrief brief={review.profile.researchBrief} renderCitations={citeReview(review.profile.sources)} />
                      : <Assessment result={review.profile} renderCitations={citeReview(review.profile.sources)} />}
                  </details>
                </li>
              ))}
            </ul>
          </section>
        )}
        <PersonEvidences profile={profile} citationNumbers={citationNumbers} reviews={[
          ...(currentBrief ? [{ sources: currentBrief.sources, label: briefLabel }] : []),
          ...reviews.map(({ profile, approvedAt }) => ({
            sources: profile.sources, label: `Review · ${dateFormat.format(new Date(approvedAt))}`,
          })),
        ]} />
      </div>
    </>
  );
}
