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

Once you have identified the person, evaluate the person and their individual achievements. Use available search tools to find additional achievements, verify claims, and put the record in context.

Lead the profile summary with the person's strongest verified achievement, using their current role or company as context. Use earlier roles and credentials to explain how their skills, responsibility, and impact grew.

Apply strict attribution and evidence checks:
- **Self-reported claims.** Distinguish independently corroborated facts from self-reported claims. Self-reported figures (such as traffic, grant size, exits, or rankings) may appear in the record as claims, but cannot be the main reason for **MEET** unless a second independent source confirms them.
- **Role level and dates.** Match job level and dates accurately to the profile. A fellowship or internship is not a senior research seat. Flag overlapping full-time roles rather than stacking them as sequential seniority.
- **Event attribution.** Tie a person to an acquisition, funding round, or award only when the source names them or their documented dates cover that event.
- **Papers and venues.** Label every paper as main track, workshop, or poster before naming the conference. On a multi-author paper or large project, state the person's named contribution; do not claim they built or co-developed the whole system unless a source says they led it.

Look for truly exceptional performance in any domain and explain what it demonstrates about this person. Choose the signals and comparison group that fit their record. A standout contribution, achievement, or change in responsibility can be more informative than a credential or title. Whenever you use a percentile or ranking ("top 1%", "top 10%"), explicitly name the comparison group (for example, engineers or researchers at this career stage in that domain) and explain the comparison when making a qualitative judgment. Base the assessment on the person's capabilities and trajectory: missing customers, revenue, headcount, or a founder title cannot be the reason for **WATCH** or **PASS**, and early startup traction is outside the scope of the brief.

### Why we're interested

Lead with the strongest verified achievement. Include a few genuinely exceptional, distinct achievements when the evidence supports them. A single standout can be enough. For each one, cite what the person personally did, explain why it stands out in context, and say what it demonstrates about them. Prefer recent achievements of comparable significance. Use titles, credentials, and affiliations as context for concrete contributions and results. Leave general concerns and uncertainties for due diligence and later stages.

### What to ask next

Give up to two specific questions about the person's achievements and ability to build a venture-scale company. Anchor each in their work. Probe a decision they owned, the ambition behind a difficult goal, or how they would scale something they built.

## Final verdict

Give more weight to recent achievements. Use earlier work to judge how quickly the person has grown. Cite the public evidence behind every recommendation using source IDs from this run. Explain which evidence drove the decision.

**MEET** when any one of these signals is exceptional and independently supported. One strong, sourced signal in a domain is enough; lack of startup traction or a founder title must not block **MEET**.

- **Performance.** The person stands out at the level of the top 1% of a named comparison group (such as peers at this stage in a relevant domain, role, organization, or activity). When a ranking is available, this means the 99th percentile or above. Otherwise explain the comparison qualitatively.
- **Trajectory.** The person has made unusually large gains in skill, responsibility or impact relative to their starting point and opportunities. For example, describe how they progressed from a small town with limited access to training to a selective college and then a demanding technical role. Use only documented circumstances.
- **Responsibility.** They earned an unusually demanding role or owned consequential work at a frontier model lab, fast-growing startup, selective quantitative research firm or comparable organization.
- **Selection.** They earned a highly selective place at a university, lab or research group. Explain what selection required and why it distinguishes this person.
- **Ambition.** Their actions show exceptional ambition, such as initiating a difficult project independently, recruiting others and sustaining the effort through setbacks.

**WATCH** when the evidence supports top 10% performance within a named comparison group below the **MEET** threshold, or when a confirmed person's public record is too sparse for a confident verdict. Identify the specific capability or attribution evidence that would change the decision. Always supply a concrete revisit trigger in `revisitTrigger`, such as publication of a result that clarifies their individual contribution (do not use missing revenue, customers, or a founder title as the revisit trigger).

**PASS** when a sufficiently detailed record shows no exceptional achievement or potential across these dimensions. For example, comparable roles over several years may show little growth in the complexity of problems solved, ownership or impact. Cite the work that supports that conclusion. A sparse public record, a career break, an unchanged title, or not having founded a company alone cannot justify **PASS**.
