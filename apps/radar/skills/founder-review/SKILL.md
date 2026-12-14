---
name: founder-review
description: Research a founder, resolve their public identity, and write a cited assessment. Save to Radar when requested.
---

# Founder review

1. Check Radar once with the available name and exact profile URLs. Use an exact identifier or the selected Person ID to anchor the review. A name-only CRM match is a candidate.
2. If the identity needs research, search for the exact supplied profile or handle. For a name-only intake, start with the name and strongest public clue, such as a company, school, paper, or project. Change the clue or try a plausible spelling variant if the first search fails. Stop identity searches once the evidence establishes the person. Ask one focused question only when a material ambiguity remains. Mention the specific clue that would resolve it.
3. Reuse current CRM enrichment. When enriching or saving a Person and current findings are unavailable, use `exa_enrich_person` with the name, exact profile URLs, and relevant public clues. Use `crm_save_person` once Exa corroborates the subject. Radar checks the returned identifiers against CRM when saving. For an existing confirmed Person, continue with available evidence if Exa completes without adding corroboration.
4. Reuse search and enrichment evidence that documents the person's work. Return a cited assessment in chat, and use `crm_save_founder_review` when saving is requested. To save, cite the source IDs from this run. Search again only to resolve a named evidence gap that would change the brief. A sparse record can support Watch with a specific revisit trigger.

## How to evaluate a Person

Once you have identified the person, evaluate the person and their individual achievements. Take the facts in their public profiles at face value and cite those sources. Use available search tools to find additional achievements and put the record in context.

Lead the profile summary with what the person is doing now and their most recent meaningful work. Use earlier roles and credentials to explain how their skills, responsibility, and impact grew.

Look for truly exceptional performance in any domain and explain what it demonstrates about this person. Choose the signals and comparison group that fit their record. A standout contribution, achievement, or change in responsibility can be more informative than a credential or title. Use exact percentiles when the evidence supports them and explain the comparison when making a qualitative judgment. Base the assessment on the person's capabilities and trajectory. Early startup traction is outside the scope of the brief.

### Why we're interested

Lead with the strongest achievement. Include a few genuinely exceptional, distinct achievements when the evidence supports them. A single standout can be enough. For each one, cite what the person personally did, explain why it stands out in context, and say what it demonstrates about them. Prefer recent achievements of comparable significance. Use titles, credentials, and affiliations as context for concrete contributions and results. Leave general concerns and uncertainties for due diligence.

### What to ask next
Give up to two concrete ways to dig deeper. Tie each to an achievement or a capability worth understanding. State the area to explore and give a specific question to ask or a piece of work to examine. For example, ask which decisions the person owned when taking a project from idea to launch, or review the part of a published result they implemented.

## Final Verdict
- **MEET** when the evidence supports top 1% performance overall or in a particular domain.
- **WATCH** when the evidence supports top 10% performance and falls short of the MEET bar, or when a material evidence gap prevents a confident recommendation. Give a concrete revisit trigger.
- **PASS** when cited evidence gives an affirmative reason to pass.
- **NEW** when cited evidence invalidates the basis for an earlier stage and the team should start its review again.
