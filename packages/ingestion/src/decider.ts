import { decisionsSchema, domainTree, groups, options, required, single, type Tags } from "@boldcap/domain/tags";
import { z } from "zod";

const questions: Record<string, { type: string; instructions: string; criteria?: Record<string, string> }> = {};
const guidance: Record<string, string> = {
  geography:
    "Where is the person's current usual professional base? Require a stated current work location for the person. Skip if the location describes only a startup, employer, university or temporary visit. Ignore name and education.",
  education:
    "Highest institution tier attended for a degree? Tier 1 includes IITs, IISc, BITS Pilani, IIIT Hyderabad, ISI, Stanford, MIT, Georgia Tech, Berkeley, CMU, Oxford, Cambridge, ETH Zurich and comparable top universities. Other requires documented attendance elsewhere. Ignore employment.",
  technical:
    "Does this person have a hands-on technical background? Choose Technical for present or past engineering, programming, hardware design or technical research, even if now in management. Choose Non-technical for a business background such as sales, marketing or operations. Select the closest match based on the work described.",
  origin:
    "Is this person of Indian origin or background? Choose Indian if their name, education in India, work history in India, or stated background indicates Indian origin or diaspora, regardless of current location. Choose Other otherwise. Select the closest match based on the profile.",
  career:
    "Current career stage based on explicit title or seniority? Prefer current founder over executive and doctoral researcher over student. Do not guess from publications.",
};
const definitions: Record<string, string> = {
  "Big Tech": "employment at a major technology company such as Google, Microsoft, Meta, Amazon, Apple or Nvidia",
  "Early-stage startup": "work at a startup during its early or seed stage",
  "Research lab": "work at an academic or industrial research lab (a paper alone is insufficient)",
  "Quant firm": "work at a quantitative trading or investment firm",
  "None of these":
    "documented employment exclusively outside Big Tech, early-stage startups, research labs and quantitative firms",
  "Previous founder": "founding or co-founding a prior venture (exclude founding engineers and current venture alone)",
  "Previous exit": "a completed acquisition or IPO of a venture this person founded",
};
const binary = [...options.experience, ...options.founder, ...options.domains];
for (const g of groups.filter(single)) {
  questions[g] = {
    type: "choice",
    instructions: guidance[g] + (required(g) ? "" : " Skip if evidence is missing or ambiguous."),
    criteria: {
      ...Object.fromEntries(options[g].map((v, i) => ["v" + i, v])),
      ...(!required(g) ? { skip: "Insufficient evidence" } : {}),
    },
  };
}
binary.forEach((v, i) => {
  const topic = domainTree["Applied AI"].includes(v) ? "building AI applications for " + v : v;
  const instructions = definitions[v]
    ? "Does the profile explicitly demonstrate " + definitions[v] + "? If insufficient evidence, answer no."
    : v === "Other"
      ? "Is a professional domain explicitly identified outside the other listed domains?"
      : "Do the authored papers, projects, job or other supplied facts specifically focus on " +
        topic +
        "? Require direct topic evidence.";
  questions["tag" + i] = { type: "noul", instructions };
});

const probability = z.number().min(0).max(1);
const choice = z.object({ choice: z.string(), probabilities: z.record(z.string(), probability) });
const yes = z.object({ noul: probability });

export async function classify(state: string, key: string, model = "perplexity/pplx-decider-v1.3:free") {
  const response = await fetch("https://openrouter.ai/api/v1/decisions", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ model, state, questions }),
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error("Decider HTTP " + response.status);
  const { answers, usage } = await response.json();
  const tags: Tags = {};
  for (const g of groups.filter(single)) {
    const a = choice.parse(answers[g]);
    if (!required(g) && a.choice === "skip") continue;
    const index = options[g].findIndex((_, i) => "v" + i === a.choice);
    if (index < 0 || a.probabilities[a.choice] === undefined) throw new Error("Invalid Decider choice");
    if (required(g) || a.probabilities[a.choice] >= 0.65) tags[g] = [options[g][index]];
  }
  const scores = new Map(binary.map((v, i) => [v, yes.parse(answers["tag" + i]).noul]));
  const supported = (v: string) => (scores.get(v) ?? 0) >= (options.domains.includes(v) ? 0.88 : 0.9);
  tags.experience = options.experience.filter((v) => v !== "None of these" && supported(v));
  if (!tags.experience.length && supported("None of these")) tags.experience = ["None of these"];
  if (supported("Previous exit")) tags.founder = ["Previous founder", "Previous exit"];
  else if (supported("Previous founder")) tags.founder = ["Previous founder"];
  tags.domains = options.domains
    .filter((v) => supported(v) && v !== "Other" && !domainTree[v]?.some(supported))
    .sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0))
    .slice(0, 5);
  if (!tags.domains.length && supported("Other")) tags.domains = ["Other"];
  if (!tags.domains.length) delete tags.domains;
  if (!tags.experience.length) delete tags.experience;
  return { tags: decisionsSchema.parse(tags), cost: usage?.cost };
}
