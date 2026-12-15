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

Once you have identified the person, evaluate the person and their individual achievements. Take the facts in their public profiles at face value and cite those sources. Use available search tools to find additional achievements and put the record in context.

Lead the profile summary with what the person is doing now and their most recent meaningful work. Use earlier roles and credentials to explain how their skills, responsibility, and impact grew.

Look for truly exceptional performance in any domain and explain what it demonstrates about this person. Choose the signals and comparison group that fit their record. A standout contribution, achievement, or change in responsibility can be more informative than a credential or title. Use exact percentiles when the evidence supports them and explain the comparison when making a qualitative judgment. Base the assessment on the person's capabilities and trajectory. Early startup traction is outside the scope of the brief.

### Why we're interested

Lead with the strongest achievement. Include a few genuinely exceptional, distinct achievements when the evidence supports them. A single standout can be enough. For each one, cite what the person personally did, explain why it stands out in context, and say what it demonstrates about them. Prefer recent achievements of comparable significance. Use titles, credentials, and affiliations as context for concrete contributions and results. Leave general concerns and uncertainties for due diligence and later stages.

### What to ask next

Give up to two specific questions about the person's achievements and ability to build a venture-scale company. Anchor each in their work. Probe a decision they owned, the ambition behind a difficult goal, or how they would scale something they built.

## Final verdict

Give more weight to recent achievements. Use earlier work to judge how quickly the person has grown. Cite the public evidence behind every recommendation using source IDs from this run. Explain which evidence drove the decision.

**MEET** when any one of these signals is exceptional and well supported.

- **Performance.** The person stands out at the level of the top 1% in a relevant domain, role, organization or activity. When a ranking is available, this means the 99th percentile or above. Otherwise explain the comparison qualitatively.
- **Trajectory.** The person has made unusually large gains in skill, responsibility or impact relative to their starting point and opportunities. For example, describe how they progressed from a small town with limited access to training to a selective college and then a demanding technical role. Use only documented circumstances.
- **Responsibility.** They earned an unusually demanding role or owned consequential work at a frontier model lab, fast-growing startup, selective quantitative research firm or comparable organization.
- **Selection.** They earned a highly selective place at a university, lab or research group. Explain what selection required and why it distinguishes this person.
- **Ambition.** Their actions show exceptional ambition, such as initiating a difficult project independently, recruiting others and sustaining the effort through setbacks.

**WATCH** when the evidence supports top 10% performance below the MEET threshold, or when a confirmed person's public record is too sparse for a confident verdict. Identify the specific evidence that would change the decision. Always supply a concrete revisit trigger in `revisitTrigger`, such as publication of a result that clarifies their individual contribution.

**PASS** when a sufficiently detailed record shows no exceptional achievement or potential across these dimensions. For example, comparable roles over several years may show little growth in the complexity of problems solved, ownership or impact. Cite the work that supports that conclusion. A sparse public record, a career break or an unchanged title alone cannot justify PASS.
