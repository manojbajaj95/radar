import { z } from "zod";

import type { FounderRecord, Source } from "@/lib/review";
import { type CrmPerson, type CrmPersonNote, linkValue, nameOf, publicUrl } from "./twenty";

const pageInput = z.object({
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(50)).optional(),
  cursor: z.string().min(1).max(1024).optional(),
});

export function founderPage(request: Request) {
  const params = new URL(request.url).searchParams;
  const { limit = 20, cursor } = pageInput.parse({
    limit: params.get("limit") ?? undefined,
    cursor: params.get("cursor") ?? undefined,
  });
  return { params, limit, cursor };
}

export function crmResponse(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function founderRecord(person: CrmPerson, notes: CrmPersonNote[] = []): FounderRecord {
  const fromCrm = (value: string) => ({ value, sourceIds: [] });
  const company = person.company;
  const linkedIn = publicUrl(linkValue(person.linkedinLink));
  const companyLinkedIn = publicUrl(linkValue(company?.linkedinLink));
  const domain = linkValue(company?.domainName);
  const website = publicUrl(domain) ?? (domain && !domain.includes("://") ? publicUrl(`https://${domain}`) : null);
  const sources: Source[] = [];
  const personalNotes = notes.flatMap(({ id, title, bodyV2 }) => {
    const value = bodyV2?.markdown?.trim() || title?.trim();
    if (!value) return [];
    const sourceId = `crm-note-${id}`;
    sources.push({ id: sourceId, kind: "crm", label: title, excerpt: value.slice(0, 800) });
    return [{ value, sourceIds: [sourceId] }];
  });
  return {
    id: person.id,
    companyId: person.companyId,
    personalDetails: {
      name: fromCrm(nameOf(person)),
      jobTitle: person.jobTitle?.trim() ? fromCrm(person.jobTitle) : undefined,
      linkedInUrl: linkedIn ? fromCrm(linkedIn) : undefined,
      notes: personalNotes,
    },
    companyDetails: company && {
      name: fromCrm(company.name),
      websiteUrl: website ? fromCrm(website) : undefined,
      linkedInUrl: companyLinkedIn ? fromCrm(companyLinkedIn) : undefined,
    },
    ...(sources.length ? { sources } : {}),
  };
}
