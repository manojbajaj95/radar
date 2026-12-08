import { personIdentifierUrl, publicPersonIdentifier } from "@boldcap/ingestion/person-research";
import { z } from "zod";

import { env } from "./request";

export function linkedinProfileUrl(value: string) {
  const identifier = publicPersonIdentifier(value);
  if (identifier?.kind === "linkedin") return personIdentifierUrl(identifier.kind, identifier.value);
}

export const linkedinProfileInput = { url: z.string().trim().max(2000).refine((url) => !!linkedinProfileUrl(url), {
  message: "Use a public LinkedIn person profile URL (/in/).",
}) };

const text = z.string().trim().transform((value) => value.slice(0, 600)).nullish();
const date = z.object({ year: z.number().nullish(), month: text, text }).nullish();
const period = { startDate: date, endDate: date };
const positions = z.array(z.object({ position: text, companyName: text, description: text, ...period }))
  .transform((items) => items.slice(0, 15)).nullish();
export const linkedinProfileSchema = z.object({
  firstName: text,
  lastName: text,
  headline: text,
  about: text,
  location: z.object({ linkedinText: text }).nullish(),
  currentPosition: positions,
  experience: positions,
  education: z.array(z.object({ schoolName: text, degree: text, fieldOfStudy: text, period: text, ...period }))
    .transform((items) => items.slice(0, 10)).nullish(),
});

const harvestResponse = z.object({
  status: z.number().optional(),
  element: linkedinProfileSchema.extend({ linkedinUrl: z.string().nullish(), publicIdentifier: z.string().nullish() }),
});

export async function getLinkedinProfile(url: string, signal: AbortSignal) {
  const profileUrl = linkedinProfileUrl(url);
  if (!profileUrl) throw new Error("Invalid LinkedIn profile URL.");
  const endpoint = new URL("https://api.harvestapi.io/linkedin/profile");
  endpoint.searchParams.set("query", profileUrl);
  const response = await fetch(endpoint, {
    headers: { "X-API-Key": env("HARVEST_API_KEY") },
    signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new Error("HarvestAPI profile request failed.");

  const { status, element: { linkedinUrl, publicIdentifier, ...profile } } = harvestResponse.parse(await response.json());
  const returnedUrl = linkedinUrl ?? (publicIdentifier ? personIdentifierUrl("linkedin", publicIdentifier) : undefined);
  const name = [profile.firstName, profile.lastName].filter(Boolean).join(" ");
  if ((status !== undefined && (status < 200 || status >= 300)) || !name ||
      !returnedUrl || linkedinProfileUrl(returnedUrl) !== profileUrl) {
    throw new Error("HarvestAPI did not return the requested LinkedIn profile.");
  }

  const roles = (profile.experience?.length ? profile.experience : profile.currentPosition) ?? [];
  const excerpt = [
    name,
    profile.headline,
    ...roles.map(({ position, companyName }) => [position, companyName].filter(Boolean).join(" at ")),
    ...(profile.education ?? []).map(({ degree, fieldOfStudy, schoolName }) => [degree, fieldOfStudy, schoolName].filter(Boolean).join(", ")),
    profile.about,
  ].filter(Boolean).join("\n").slice(0, 2200);
  return { profile, url: profileUrl, label: `${name} on LinkedIn`, excerpt };
}
