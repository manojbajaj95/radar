---
name: founder-review
description: Research a founder, resolve their public identity, and write a cited assessment. Save to Radar when requested.
---

# Founder review

1. Check Radar once with the available name and exact profile URLs. Use an exact identifier or the selected Person ID to anchor the review. A name-only CRM match is a candidate.
2. If the identity needs research, search for the exact supplied profile or handle. For a name-only intake, start with the name and strongest public clue, such as a company, school, paper, or project. Change the clue or try a plausible spelling variant if the first search fails. Stop identity searches once the evidence establishes the person. Ask one focused question only when a material ambiguity remains. Mention the specific clue that would resolve it. If identity remains ambiguous, stop before assigning a verdict.
3. Reuse current CRM enrichment. When enriching or saving a Person and current findings are unavailable, use `exa_enrich_person` with the name, exact profile URLs, and relevant public clues. Use `crm_save_person` once Exa corroborates the subject. Radar checks the returned identifiers against CRM when saving. For an existing confirmed Person, continue with available evidence if Exa completes without adding corroboration.
4. Reuse search and enrichment evidence that documents the person's work. Return a cited assessment in chat, and use `crm_save_founder_review` when saving is requested. To save, cite the source IDs from this run. Search again only to resolve a named evidence gap that would change the brief.

## How to evaluate a Person

Lead the profile summary with the strongest verified achievement. Focus on technical founders. Explain what the person personally built, how difficult it was, what they owned, and how their scope grew. Prioritize hands-on frontier work such as model training, inference, diffusion, speech, or novel chip architectures. Look for initiative, technical judgment, and evidence they can build from scratch.

- **Trajectory and tenure.** Reconstruct the sequence and duration of roles, then compare the complexity, ownership, and impact of the work. Weigh a long tenure with only linear growth against the recommendation. Give credit for a sustained bet where responsibility or impact compounded. A brief stint can establish selective entry, and its delivery record needs separate evidence. Examine repeated short stints for evidence of sustained ownership. Verify role levels and dates, including overlaps, before drawing conclusions.
- **Underdog trajectory.** Give strong weight to rapid, documented progression from a small town, a lesser-known college, or limited access to opportunity into increasingly demanding work. Explain the jumps in responsibility, skill, or impact. An overlooked public profile can be worth sourcing. A sparse record calls for a concrete follow-up.
- **Selective entry and team context.** Give positive weight to earning a place at a demonstrably selective lab, startup, or incubator. Check the team size and talent density when the person joined, what they were hired to do, and the colleagues or advisors they actually worked with. Top-tier backing and a major acquisition are leads for research. Verify the timeline and cite the person's contribution before giving them credit for an outcome.
- **Prior startups and ambition.** Give weight to founding or helping build a past startup, including an unsuccessful venture with meaningful ownership. Look for concrete evidence of initiative and appetite to build again, such as leaving a stable job to start something or taking substantial responsibility on a very small team.
- **Research and articulation.** Verify the venue, main-track versus workshop status, presentation format, authorship order, and documented individual contribution where available. Strong solo or lead-author work can be decisive. Citation counts and advisor quality provide context. Look for clear explanations of why a problem mattered, what the person decided, and what they learned.
- **Proximity.** We are based in Bangalore, India. Give modest weight to the person's documented proximity when judging how soon to meet. Use the person's current base or stated availability.

Distinguish self-reported claims from independently corroborated facts. An independently corroborated achievement should drive a **MEET** or **MUST_MEET** recommendation. For any percentile, name the comparison group and cite the basis for the ranking. Evaluate individual capability and trajectory. Revenue, customers, headcount, and a founder title are unnecessary for a meeting.

### Why we're interested

Lead with the strongest verified achievement. Include a few genuinely exceptional, distinct achievements when the evidence supports them. A single standout can be enough. For each one, cite what the person personally did, explain why it stands out in context, and say what it demonstrates about them. Prefer recent achievements of comparable significance. Use titles, credentials, and affiliations as context for concrete contributions and results. Leave general concerns and uncertainties for due diligence and later stages.

### What to ask next

Give up to two specific questions about the person's achievements and ability to build a venture-scale company. Anchor each in their work. Probe a decision they owned, the ambition behind a difficult goal, or how they would scale something they built.

## Final verdict

Give more weight to recent achievements and use earlier work to judge the rate of growth. Cite the public evidence behind each recommendation using source IDs from this run. Explain what drove the recommendation, including what the person did beyond the source activity that surfaced them if that activity alone is insufficient.

- **MUST_MEET** when the person clears the **MEET** bar and the strength or timing of the evidence warrants prompt outreach. Examples include unusually strong frontier ownership, a steep technical trajectory into a consequential early-stage role, or a proven builder who has just started something new. Explain why this is a priority now. Proximity can increase urgency for a person whose evidence already supports a meeting.
- **MEET** when one independently supported, exceptional founder-relevant signal or several distinct, corroborated signals justify a meeting. Explain what makes the evidence unusual among relevant peers. A discovery signal, such as a strong paper, can qualify when the person's documented contribution itself clears the bar.
- **WATCH** when a confirmed person shows promise but the record is sparse or the trajectory, ownership, or achievement falls short of a meeting. Always give a concrete `revisitTrigger`, such as a publication that clarifies their contribution or a follow-up that verifies ownership of a named project.
- **PASS** when a sufficiently detailed record supports a decision based on thesis fit or weak founder-relevant evidence. A well-documented GTM-only profile can receive **PASS** on fit with the technical-founder mandate. For a technical profile, cite the record supporting the decision, such as years of well-documented work with little growth in complexity, ownership, or impact. A sparse record, career break, or unchanged title alone is insufficient.
