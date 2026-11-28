import { z } from "zod";

export type AuthorResearchInput = {
  name: string;
  source: string;
  title: string;
  url: string;
  paperId?: string;
  occurredAt?: string;
  otherObservedPeople: string[];
  knownProfileUrls?: string[];
};

const fields = {
  identityEvidence: "Explain the strongest evidence connecting a public profile to this specific author and signal. If inconclusive, explain the gap.",
  sourceAffiliation: "The affiliation attributed to this author in the original work. Include only the institution name.",
  employer: "Current employer, when established by recent evidence independent of the paper affiliation.",
  jobTitle: "Current professional title, when independently supported.",
  linkedin: "Canonical LinkedIn personal profile URL, only when evidence ties it to this author.",
  github: "Canonical GitHub user profile URL, only when evidence ties it to this author.",
  orcid: "Canonical ORCID profile URL, only when evidence ties it to this author.",
  summary: "One factual sentence about this author's observed work and supported professional context. Cite the paper and any source needed to substantiate additional facts.",
};

export const scoutIdentityStatusSchema = z.enum(["matched", "ambiguous", "unresolved"]);
const fieldName = z.enum(Object.keys(fields) as [keyof typeof fields, ...(keyof typeof fields)[]]);
const citation = z.object({ url: z.httpUrl(), title: z.string().nullish() });
const confidenceSchema = z.enum(["low", "medium", "high"]).nullable();
export const scoutAuthorFindingSchema = z.object({
  field: fieldName,
  value: z.string().trim().min(1),
  citations: z.array(citation).min(1),
  confidence: confidenceSchema,
});
const responseSchema = z.object({
  output: z.object({
    content: z.record(z.string(), z.unknown()),
    grounding: z.array(z.object({
      field: z.string(),
      citations: z.array(citation),
      confidence: confidenceSchema.optional(),
    })),
  }),
});

export async function researchScoutAuthor(input: AuthorResearchInput, apiKey: string) {
  const response = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: { "x-api-key": apiKey, "content-type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      query: `Research the public professional background of ${input.name} from this Scout signal: ${JSON.stringify(input)}`,
      type: "deep-lite",
      numResults: 6,
      systemPrompt: [
        "Cite the originating work for authorship and separately corroborate any external profile.",
        "People listed alongside this author can provide coauthor clues for papers.",
        "When known profile URLs are supplied, use them to anchor the research and cite evidence for each proposed field.",
        "A matching name, affiliation, or byline does not establish a profile match. Look for an external profile that mentions the work, a paper or institutional page that links the profile, or another specific connection to the author's work.",
        "Use ambiguous for competing identities and unresolved when evidence cannot tie a profile to the work.",
        "Leave unsupported fields empty. A paper affiliation by itself does not establish a current employer, job title, or founder role.",
      ].join(" "),
      outputSchema: {
        type: "object",
        properties: {
          identityStatus: { type: "string", enum: scoutIdentityStatusSchema.options },
          ...Object.fromEntries(Object.entries(fields).map(([field, description]) => [field, { type: "string", description }])),
        },
        required: ["identityStatus"],
      },
    }),
  });
  if (!response.ok) throw new Error(`Exa Search returned HTTP ${response.status}.`);
  const parsed = responseSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("Exa Search returned an unexpected result.");

  const { content, grounding } = parsed.data.output;
  const findings = grounding.flatMap(({ field, citations, confidence }) => {
    const key = fieldName.safeParse(field.replace(/^\$?\./, ""));
    if (!key.success || !citations.length) return [];
    const value = content[key.data];
    if (typeof value !== "string" || !value.trim()) return [];
    if (["linkedin", "github", "orcid"].includes(key.data) && !z.httpUrl().safeParse(value).success) return [];
    return [{ field: key.data, value: value.trim(), citations, confidence: confidence ?? null }];
  });
  const status = scoutIdentityStatusSchema.safeParse(content.identityStatus).data ?? "unresolved";
  const supported = findings.some(({ field, confidence }) => field === "identityEvidence" && confidence === "high");
  const exaIdentityStatus = status === "matched" && !supported ? "unresolved" : status;
  return { exaIdentityStatus, findings };
}
