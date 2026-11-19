# VC Investment Intelligence checklist

Follow the order below. First connect a small workflow in Twenty with one synthetic founder and deal. Then deepen each capability. Automated tests are the final phase. Approve each implementation scope before changes. Use type checking, lint, builds, and manual acceptance checks as appropriate throughout delivery.

The starting point is the existing Person status board and attributed Person/Deal decision flow. See the [current implementation](README.md#current-implementation) and the [capability plan](vc_investment_intelligence_plan.md#5-independently-working-implementation-sequence).

## Pass 1 — Connect the workflow

### 1. Start with a founder in Twenty

- [ ] Use a synthetic Person to walk through the existing founder status board and decision flow.
- [ ] Link a Company and an Opportunity where a deal exists. Keep the Person as the enduring identity across companies and projects.
- [ ] Attach a synthetic meeting note using native Twenty Notes.
- [ ] Verify that the Person works with or without a Company or Opportunity and that each linked record has a clear role.

### 2. Enrich the founder and capture evidence

- [x] Use Parallel to enrich a list of founders from available public identifiers such as a name, profile link, social handle, or personal website. Propose education, employment, prior ventures, and notable projects.
- [ ] Review identity before attaching findings to the existing Twenty Person. Show citations and flag ambiguous matches, conflicting sources, and missing fields.
- [ ] Save a small set of evidence items from the linked note and one public source.
- [ ] Retain the source, author or publisher, relevant excerpt, and uncertainty for each material claim.
- [ ] Record when the information applied and when the fund learned it.
- [ ] Show the evidence and its source from the existing Twenty workflow.
- [ ] Verify that a partner can find what was known on a chosen date and open the original source.

### 3. Score the founder and generate an AI recommendation

- [ ] Define which founder attributes to score and what evidence qualifies, starting with education, employment, and demonstrated accomplishments. Use draft scoring anchors for partner review: Stanford degree **10**, other schools on an agreed scale, big tech **9**, frontier lab **10**, and top quant firm such as HRT **10**.
- [ ] Agree on weights and aggregation, including how to handle overlapping signals and missing evidence. Keep founder scoring separate from fund fit.
- [ ] Agree on a minimal partner-approved thesis rubric for the first assessment. Use clearly labelled illustrative criteria for synthetic walkthroughs.
- [ ] Check eligibility and record fund fit, founder or opportunity quality, deal readiness, and missing evidence separately.
- [ ] Tie each material assessment claim to evidence and store the thesis version and evidence snapshot.
- [ ] Show an AI recommendation on the Person record: **Worth talking to**, **Pass**, or **Need more evidence**. Include a short rationale, supporting citations, and what would change the recommendation. The partner makes the decision through **Record decision**.
- [ ] Verify that a partner can trace the founder score and AI rationale to the evidence and see which questions remain open.

### 4. Record a partner decision and feedback

- [ ] Use the existing Record decision flow to capture the partner, date, and rationale.
- [ ] Make the assessment and evidence consulted for the decision retrievable from its history.
- [ ] Capture one attributed correction or disagreement against the specific assessment.
- [ ] Record one explicit condition for revisiting the decision.
- [ ] Verify that a later correction leaves the original evidence snapshot, assessment, and decision readable.

### 5. Write a short founder case study

- [ ] Start research from an existing Person or Company with a known URL or source identifier.
- [ ] Use one approved source to create a short cited case study covering career trajectory, what the founder built, evidence of execution, open questions, and suggested conversation topics.
- [ ] Confirm identity before attaching results. Flag ambiguous matches for review.
- [ ] Verify that research results can be reviewed and reused in the next assessment.

### 6. Revisit a decision when evidence changes

- [ ] Run a bounded refresh manually for one watched founder or deal.
- [ ] Compare new evidence with the earlier snapshot and the explicit revisit condition.
- [ ] Show a cited suggestion that explains the change and the prior concern it affects.
- [ ] Verify that a partner can review the suggestion and choose whether to record a new decision.

### 7. Surface one new founder

- [ ] Run one approved source query manually and collect a small batch of candidates.
- [ ] Check candidates against existing People and show why each candidate was surfaced.
- [ ] Let a partner choose a candidate to review and carry into the same evidence and decision workflow.
- [ ] Verify that repeating the query does not create duplicate People or candidates.

#### Import founders from custom CSVs

- [ ] Accept CSVs with different column names and layouts. Suggest mappings to Twenty Person fields, such as mapping `Full Name` to the name field and `LinkedIn Profile` to the LinkedIn URL field. Let the user review and adjust the mappings.
- [ ] Preview the mapped rows. Flag missing required values, invalid URLs, and possible duplicates. Leave unknown values blank so the founder enrichment flow can fill them when evidence is available.
- [ ] Let the user choose how to handle matches. Preserve existing values when an incoming cell is blank, and report which rows were created, updated, skipped, or need correction.
- [ ] Verify manually with two synthetic CSVs that use different headers. Import one twice to check that it does not create duplicate People.

### 8. Walk through the complete first pass

- [ ] Start from a suggested founder and review their enriched profile, evidence, founder score, and AI recommendation in Twenty.
- [ ] Record a partner decision, retain feedback, and demonstrate a later revisit suggestion.
- [ ] Verify that the decision can be reconstructed from the Person or Deal, including who decided, what they knew, why they decided, and what changed.

## Pass 2 — Deepen the capabilities

### 9. Complete the CRM and decision record

- [ ] Confirm pipeline stages, meaningful pass reasons, and stage transitions with the fund.
- [ ] Capture individual partner opinions and disagreements with attribution and timestamps.
- [ ] Add a chronological history showing meetings, assessments, decisions, and revisit conditions.
- [ ] Add agreed protections for native status and stage changes that can currently bypass decision capture.
- [ ] Verify application history protections and assess whether stronger audit guarantees require an independent append-only store.

#### Deferred by request — Custom founder view

- [ ] Build a founder-specific view inside the existing Person record after approval.
- [ ] Show profile details, GitHub, X, LinkedIn, linked notes and sources, and attributed decision history.
- [ ] Preserve optional Company and Deal links, and keep sources, dates, and uncertainty visible.
- [ ] Verify that opening or editing the founder view does not automatically change status or create Company or Deal records.

#### Deferred by request — Meeting form

- [ ] Add a **Log meeting** action on Person records after approval, with optional Company and Deal links.
- [ ] Capture the meeting date, participants, what the founder is building or exploring, observations, supporting evidence, open questions, and follow-ups.
- [ ] Save the meeting as a native Twenty Note accessible from the Person’s notes and timeline.
- [ ] Verify that logging a meeting leaves status changes and decision rationale to the separate **Record decision** flow.

### 10. Build institutional memory

- [ ] Confirm which historical notes, pass decisions, and investment committee memos may be imported and which may be sent to an LLM.
- [ ] Add a repeatable import with document provenance and duplicate handling.
- [ ] Extract proposed facts, observations, beliefs, decisions, and open questions with source spans and author attribution.
- [ ] Allow partners to confirm or correct assertions. Retain corrections as revisions and keep conflicting evidence visible.
- [ ] Add structured and full-text retrieval with date filters and cited answers.
- [ ] Verify attribution and historical accuracy on approved or synthetic examples, including cases where evidence is insufficient to answer.

### 11. Build thesis management and reproducible assessment

- [ ] Confirm the fund’s stage, sector, geography, check-size, ownership, and exclusion criteria.
- [ ] Add draft, review, approval, and activation for thesis versions.
- [ ] Define how hard constraints, weighted preferences, and missing evidence affect recommendations.
- [ ] Show criterion-level scores, citations, contradictory evidence, and suggested diligence questions.
- [ ] Make assessments reproducible from frozen evidence, extracted features, thesis version, and scoring version.
- [ ] Verify that activating a new thesis preserves previous assessments and decisions.

### 12. Expand feedback and evaluated learning

- [ ] Distinguish factual corrections, quality or fit disagreements, deal constraints, sourcing feedback, and milestone updates.
- [ ] Use approved corrections and relevant historical cases to improve future recommendations.
- [ ] Define the amount and quality of feedback needed before learning partner or fund preferences.
- [ ] Evaluate candidate rankings on chronologically later cases against the active version and thesis-only baseline.
- [ ] Record training inputs, metrics, and subgroup findings. Require partner approval for activation and support rollback.
- [ ] Evaluate later outcomes separately from partner interest, diligence, and investment decisions.

### 13. Expand founder and company research

- [ ] Confirm which providers are permitted and configure them through server-side settings.
- [ ] Add source adapters and a research planner that can start from a Person, Company, or URL.
- [ ] Improve identity resolution for same-name founders, multiple ventures, and conflicting affiliations.
- [ ] Build separate founder and company dossiers with cited material claims, unknowns, and conflicts.
- [ ] Expand the founder case study into a reusable deep dive. After a meeting or decision, add what the fund learned, which initial signals held up, and which questions remain.
- [ ] Retain source provenance, retrieval dates, and evidence snapshots. Reuse fresh results where practical.
- [ ] Verify research quality and identity attribution across difficult synthetic or approved examples.

### 14. Validate and harden Twenty job execution

- [ ] Verify cron and record-event or workflow triggers against a small synthetic job.
- [ ] Verify deploy, restart, and upgrade behavior, workspace dependency bundling, function duration, and failure visibility.
- [ ] Verify permissions across roles for records, APIs, widgets, and exports before using confidential data.
- [ ] Add run state, cursors, checkpoints, idempotency keys, retries, and scoped backfills as jobs need them.
- [ ] Set rate, concurrency, and cost budgets. Track duration, errors, yield, and result links.
- [ ] Demonstrate resume after interruption, safe duplicate delivery, and isolation when a source fails.
- [ ] Reassess worker or storage needs using measured limits in Twenty.

### 15. Automate monitoring and sourcing

- [ ] Schedule bounded watchlist refreshes that link meaningful changes to specific revisit conditions.
- [ ] Show which milestones are reported and which are independently verified. Reduce duplicate and low-value alerts.
- [ ] Add a second independent source for discovery and use approved thesis criteria to rank and explain candidates.
- [ ] Track source yield, qualified founders, cost, and partner feedback on lead relevance.
- [ ] Verify that feedback about candidate relevance improves sourcing while preserving independent assessments of founder quality.

### 16. Complete the investment workspace and governance

- [ ] Add Twenty views for cited scorecards, recommendations, revisit alerts, pending decisions, and partner disagreements.
- [ ] Generate meeting briefs and investment memos linked to the research and assessment versions they use.
- [ ] Add daily briefings. Consider relationship and warm-introduction features once consent and access are confirmed.
- [ ] Document source usage rights, consent, retention, deletion, credentials, and operational recovery.
- [ ] Verify that partners retain authority over decisions, thesis changes, and model promotions across the full workflow.

## Planned folder locations

The Twenty integration lives in `apps/investment-decisions`, and shared decision logic already lives in `packages/domain`. The empty directories below reserve locations for later approved work. Git does not track empty directories.

| Capability | Folder |
| --- | --- |
| Institutional memory | `packages/memory` |
| Research | `packages/research` |
| Thesis | `packages/thesis` |
| Scoring | `packages/scoring` |
| Partner feedback | `packages/feedback` |
| Learning | `packages/learning` |
| Evaluation | `packages/evaluation` |
| Sourcing | `packages/sourcing` |
| Monitoring | `packages/monitoring` |
| Source integrations | `packages/sources` |
| Shared dependency interfaces | `packages/ports` |
| Schemas, rubric, evaluation protocol, and runbooks | `docs` |

## Final phase — Automated tests

- [ ] Approve a change to the current repository rule before adding automated tests or test tooling.
- [ ] Cover decision retries and attribution, evidence provenance and historical replay, assessment reproducibility, and preservation of prior decisions.
- [ ] Cover permissions, job recovery, identity deduplication, monitoring alerts, and the connected founder-to-revisit workflow with synthetic fixtures.
