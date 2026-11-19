# AI-Native VC Investment Intelligence System

> **Architecture and implementation plan**  
> Updated: 18 November 2026 · Status: architecture direction agreed; runtime constraints and fund-specific rules still to validate

**Current implementation and delivery amendments (18 November 2026):** Reuse the existing Twenty Cloud workspace at `boldcap.twenty.com`; do not provision a self-hosted instance. The user has directed **breadth before depth**: establish a simple connected workflow across the capabilities below, then deepen each area through approved scopes. The numbered stages remain a capability/dependency reference. Do not write tests or add test tooling; use type checking, lint, builds, and manual checks. Meeting forms are deferred in `TODOS.md`, and validation rules remain deferred. `README.md` describes the actual implementation and root setup commands; the full model below is the target architecture, not a claim that all capabilities exist.

## 1. Product objective and agreed decisions

Build an **internal, AI-native deal-sourcing, research, investment-decision and institutional-learning platform for a pre-seed VC fund**. Its fundamental competitive advantage is not a large list of startups. It is a persistent understanding of **what the fund learned, what partners believed, why a deal progressed or was passed, what would change the decision, and how new evidence and feedback should affect future rankings**.

**End-state question:** *“Who should we talk to now, why, what did we previously learn about this founder/company or similar deals, and what changed?”*

**Implementation philosophy:** Establish a **simple connected first pass across capabilities**, then deepen each area. Implement and verify one approved scope at a time; do not present empty modules or contracts as working product capabilities.

### Finalized architectural choices

| Area | Agreed approach | Why |
|---|---|---|
| CRM | **Existing Twenty Cloud workspace** | Reuse `boldcap.twenty.com`, including companies, people, opportunities, Kanban, notes, permissions and workflows |
| Primary UI | **Twenty UI + Twenty Apps custom React components** | No duplicated Next.js CRM frontend; add specialized investor views only where needed |
| App/backend runtime | **Twenty Logic Functions, native workflows, cron and record-event triggers** | Reuse scheduling, event handling, application APIs and operational execution |
| Language | **TypeScript end to end** | Shared types and libraries; no Python/FastAPI requirement |
| Proprietary logic | **Independent TypeScript packages, imported into Twenty adapters** | Logic remains portable to CLI, other runtimes and services |
| Persistence | **Twenty custom objects first**, with clear ownership and audit rules | Minimize infrastructure; introduce a separate first-party store only if invariants or scale demand it |
| LLM | Claude API behind a provider interface | Research/extraction/reasoning, but not the final authority over investment decisions |
| External data | GitHub, arXiv, OpenAlex, public web, registries; Harmonic/Evertrace as **optional replaceable adapters** | Avoid data-vendor lock-in |
| Learning | Memory-based adaptation → approved preference learning → outcome-based evaluation | Feedback must close the loop without equating prior fund decisions with absolute truth |
| Forking | **No Twenty fork by default** | Use supported app/extension APIs first |
| Extra infrastructure | Add only for measured gaps | No default Cloud Tasks, Cloud Run Jobs, separate Node server, graph database or additional CRM |

**Explicitly superseded earlier proposals:** Python/FastAPI intelligence API, always-on independent worker, separate custom CRM frontend, and mandatory separate intelligence database. These are *fallbacks*, not the initial architecture.

### Non-negotiable properties

1. **Temporal evidence:** Know what was available *at decision time* versus what emerged afterward.
2. **Accountable learning:** Track partner attribution, uncertainty, disagreements, model version and feedback provenance.
3. **Distinct meanings:** A deal rejection can reflect valuation, ownership, timing or fund constraints rather than weak founder quality.
4. **Owned intelligence:** The fund retains ownership of its first-party research and decision history, subject to third-party source licensing.
5. **Human authority:** Models recommend; partners approve investments, policy changes and learning-model promotions.
6. **Independent core:** No `twenty-sdk` import or Twenty-specific record shape inside reusable domain logic.

---

## 2. Reference architecture

```text
         Fund partners / analysts
                   |
     +-------------v------------------------------------------+
     | TWENTY APPLICATION                                     |
     | People · Companies · Opportunities · Notes · Tasks     |
     | Pipeline · Search · Record pages · Access control      |
     |                                                        |
     | Custom Twenty App                                      |
     | - Decision ledger and pass-reason forms                 |
     | - Founder intelligence and research view               |
     | - Investment scorecard / thesis editor                 |
     | - Memory timeline and feedback review                  |
     | - Recommendation dashboard                             |
     |                                                        |
     | Native triggers: cron · database events · workflows    |
     | Thin TS logic-function handlers + data/API adapters    |
     +-------------------------+------------------------------+
                               |
                         import/call
                               v
     +--------------------------------------------------------+
     | INDEPENDENT TYPESCRIPT PACKAGES                        |
     | domain · memory · research · thesis · scoring           |
     | feedback · learning · sourcing · monitoring             |
     | evaluation · source-adapters                            |
     +-------------------------+------------------------------+
                               |
                     interfaces / ports
                               v
     +--------------------------------------------------------+
     | TWENTY PERSISTENCE + OPTIONAL SOURCE SERVICES           |
     | Custom CRM objects; Twenty API                          |
     | Claude API; GitHub; arXiv; OpenAlex; web; registries    |
     | Optional GCS for source files; optional pgvector / DB   |
     | Optional Harmonic and Evertrace                          |
     +--------------------------------------------------------+
```

### Responsibilities and boundaries

**Twenty owns:** workflow triggers, authentication, CRM permissions, contacts, companies, opportunities/deal stages, notes and tasks, application navigation, UI widgets, and normal CRM record CRUD.

**Twenty integration layer owns:** mapping CRM records into domain objects, reading/writing custom objects, handling cron/event payloads, idempotency and resumable job state, dispatching package operations, and presenting errors.

**Independent domain packages own:** research planning, evidence parsing, knowledge extraction, versioned investment thesis, deterministic score calculations, feedback interpretation, ranking-model training, historical evaluation, sourcing strategies, and change-detection rules.

**External source adapters own:** authentication, rate limits, pagination, provider schema conversion, source-specific rights/retention metadata, and raw provenance.

**Important caveat:** Twenty's own Postgres should not be used through undocumented direct table writes; use supported APIs/custom objects. If immutable/versioned history, transaction guarantees, or query requirements cannot be met through supported APIs and authorization, add a separately owned *first-party* Postgres schema/store then. Do not assume a normal editable custom object is truly append-only.

---

## 3. Repository layout and implementation rules

Use a TypeScript workspace/monorepo. This structure is illustrative; choose the workspace manager compatible with the installed Twenty SDK build.

```text
vc-intelligence/
├── apps/
│   └── twenty/
│       ├── src/
│       │   ├── objects/                 # VC custom record types
│       │   ├── fields/                  # extensions of Twenty standard objects
│       │   ├── page-layouts/            # record layouts/dashboard slots
│       │   ├── front-components/        # React UI widgets
│       │   ├── logic-functions/         # cron/event/HTTP/workflow entrypoints
│       │   ├── adapters/                # Twenty API ↔ domain ports
│       │   └── application-config.ts
│       └── package.json
├── packages/
│   ├── domain/                         # typed entities, IDs, statuses, schema
│   ├── memory/                         # ingestion, assertions, belief revisions
│   ├── research/                       # research plans and evidence validation
│   ├── thesis/                         # versioning, eligibility/rubric definitions
│   ├── scoring/                        # reproducible, explainable scorecards
│   ├── feedback/                       # partner correction taxonomy
│   ├── learning/                        # preference models and promotion policy
│   ├── evaluation/                      # time-split replay, offline benchmarks
│   ├── sourcing/                        # queries, discovery, rank-for-research
│   ├── monitoring/                      # change detection and revisit conditions
│   ├── sources/                         # GitHub, arXiv, web, optional vendors
│   └── ports/                           # storage, LLM, clock, fetch, events
└── docs/
    ├── schemas.md
    ├── thesis-rubric.md
    ├── evaluation-protocol.md
    └── operating-runbooks.md
```

### Code dependency rule

```text
Twenty logic function  ──imports──> @vc/research, @vc/scoring, ...
Twenty adapter         ──implements──> @vc/ports
@vc/domain, @vc/scoring, @vc/learning  -X->  twenty-sdk
```

Business packages must accept explicit inputs/dependencies and return typed results. Verify with type checking, lint, builds, and manual checks; do not add tests. Avoid reading global environment variables or making network requests deep inside core scoring or learning functions.

Example of the intended boundary (illustrative business API, not a copied Twenty SDK signature):

```ts
// packages/scoring/src/assess.ts
export type ScoreEvidence = {
  criterion: string;
  value: number | null;     // null = not evidenced, NOT zero
  sourceIds: string[];
  confidence: number;
};

export type AssessmentInput = {
  thesisVersionId: string;
  evidenceSnapshotId: string;
  criteria: ScoreEvidence[];
  weights: Record<string, number>;
};

export function assess(input: AssessmentInput) {
  // Pure: calculate weighted rubric dimensions, explicit unknowns,
  // hard-gate results, and evidence coverage. No IO or Twenty imports.
}
```

```ts
// apps/twenty/src/logic-functions/assess-deal.ts
// PSEUDOCODE — verify the exact installed SDK trigger types/exports.
import { assess } from '@vc/scoring';
import { loadDeal, saveAssessment } from '../adapters/twenty';

export async function runAssessment(dealId: string) {
  const snapshot = await loadDeal(dealId);
  const result = assess(snapshot.assessmentInput);
  await saveAssessment(dealId, result);
  return result;
}
```

The exact `defineLogicFunction` wrapper, event payloads, and package bundling must be verified against the pinned Twenty version before implementation.

---

## 4. Data model: CRM, institutional memory and learning

**Principle:** The individual **person/founder** is a first-class identity; a person may build multiple companies over time. A **deal** is an investment evaluation of a company at a particular time and is not identical to the company itself.

### 4.1 Native vs custom Twenty objects

| Record | Where | Key data / relationships |
|---|---|---|
| Person / founder | Twenty `Person` | Name, links, affiliations; relate to one or more companies |
| Startup / company | Twenty `Company` | Domain, description, sectors, operating status |
| Deal | Twenty `Opportunity` extended for VC use | Company, owner, stage, entry valuation, check size, timeline |
| Interaction | Twenty notes/tasks where suitable | Who met whom, date, content, source reference |
| PartnerAssessment | Custom object | Deal, partner, criterion opinions, notes, timestamp |
| InvestmentDecision | Custom object | Deal, decision, author/approvers, reasons, thesis version, date |
| ReconsiderationCondition | Custom object | Specific condition, related decision, verification status |
| KnowledgeAssertion | Custom object or future first-party store | Fact/observation/belief, subject, source, author, status, validity |
| EvidenceSource | Custom object or storage metadata | Original URL/document, retrieval date, provider, rights, checksum |
| ResearchRun | Custom object | Subject, plan, steps, inputs, outputs, cost, state, provenance |
| ThesisVersion | Custom object | Hard filters, dimensions, hypotheses, approval/version |
| Assessment | Custom object | Scores, criterion evidence, uncertainties, model + thesis IDs |
| FeedbackEvent | Custom object | Target assessment, correction type, partner, rationale |
| ModelVersion / EvaluationRun | Custom object or later analytics store | Training window, algorithm config, metrics, approval |
| SourceCursor / JobRun | Custom object | Adapter cursor, run status, dedupe key, retries, errors |

Do not create every table in the first step. Add records as a functional capability requires them, using stable IDs and schema migrations.

### 4.2 Decision record contract

A usable decision should capture `dealId`, `decision` (meet/diligence/invest/pass/watch), `actorId`, `decidedAt`, `reasonCodes`, `freeTextRationale`, `thesisVersionId`, `assessedEvidenceSnapshotId`, any `revisitConditions`, and links to original notes. Preserve disagreements as separate attributed partner assessments.

**Example:** “Passed due to insufficient validated demand; founder execution was positively assessed; reconsider when five paying customers demonstrate repeat usage.” The system must not interpret this as “bad founder.”

### 4.3 Evidence + temporal model

Every material assertion should record: `subjectId`, `predicate`, `value`, `assertionType`, `sourceId`, `assertedBy`, `observedAt`, `knownAt`, optional `validFrom/validTo`, `confidence`, `status` and `supersedesAssertionId`.

Use both **valid time** (when the underlying fact was true) and **known time** (when the fund learned it). Each assessment points to a fixed evidence snapshot and thesis/model versions so replay cannot leak future evidence.

For confidential data, define record- and field-level visibility for meetings, partner notes and deal decisions. Confirm enforcement across custom objects, embedded widgets, API access and exported data before storing sensitive material.

---

## 5. Independently working implementation sequence

Each capability has a standalone use case, entrypoints, persistence and manual acceptance checks. Connect simple versions before deepening individual areas; no capability requires the full system to exist.

| Order | Capability | Production-useful output |
|---|---|---|
| **0** | Twenty extension feasibility spike | Prove TS workspace package imports, custom objects, UI widget, cron/event trigger, permissions and deployment |
| **1** | VC deal CRM + decision ledger | A real deal pipeline with meetings, partner opinions, pass reasons and a trustworthy timeline |
| **2** | Institutional memory ingestion and retrieval | Import notes/memos and answer “why did we pass?” with citations and attribution |
| **3** | Thesis configuration + explainable scoring | Versioned thesis, hard filters, criterion scorecards and defensible recommendations |
| **4** | Partner feedback + evaluated learning | Correct assessments; learn partner preferences; safely promote improved ranking versions |
| **5** | Founder + company research | Source-grounded, reusable dossiers from a person/company/URL |
| **6** | Monitoring + revisit logic | New evidence triggers a reasoned suggestion to reconsider earlier decisions |
| **7** | Autonomous discovery + sourcing learning | Ranked new founders from direct source adapters, improved by analyst feedback |
| **8** | Advanced fund intelligence experience | Investor memos, daily briefings, disagreement review, warm introductions and proactive recommendations |

### Step 0 — Technical feasibility spike (required before committing to native-only execution)

1. Reuse the existing Twenty Cloud workspace with working authentication. Verify the workspace's extension compatibility and use clearly labelled synthetic records for manual checks; do not provision a self-hosted instance.
2. Define one custom object (`InvestmentDecision`) and a field on `Opportunity` using supported Twenty metadata/app APIs.
3. Implement one Twenty logic function that imports a *local workspace TypeScript package* and writes a record through the supported Twenty client.
4. Wire a cron trigger and a record-event or workflow trigger to the same reusable function; prove retries/idempotency and error visibility.
5. Embed one React front component on an opportunity record page, with a real read and write action.
6. Test deploy/restart/upgrade, function timeout and dependency bundling with a simulated long-running research job.
7. Verify role permissions and whether the custom history records can be made operationally immutable.

**Definition of done:** A partner can add a decision from a Twenty record page; a native trigger invokes portable TS logic and persists the result; the next read retrieves it; type checking, lint, build, and manual checks pass. Record hard limitations when found.

**Fallback rule:** If Twenty cannot reliably run a *bounded* task, retain Twenty as cron/orchestrator and extract only that task to a separate TS worker. Do not move the rest by default.

### Step 1 — CRM foundation, decision ledger and investor-specific UI

- Use Twenty `Person`, `Company`, and extended `Opportunity` records; establish founder↔company and company↔deal relationships.
- Add VC pipeline stages: `Discovered → Reviewing → Contacted → Meeting → Diligence → IC → Invested/Passed/Watch` (adapt to fund process).
- Add Decision, PartnerAssessment and ReconsiderationCondition objects and required fields.
- Add custom record-page panel for **Investment history** with a chronological timeline, meeting summaries, pass reasons and explicit partner disagreements.
- Write decision and partner feedback as new events/revisions; never silently overwrite the past. Add application-level protections where the underlying object remains editable.

**Done when:** Given one real historical deal, an investor can reconstruct *who spoke, what was learned, which partner disagreed, who made the final decision, why, and what would change it*.

### Step 2 — Memory ingestion and retrieval

- Start with manual note entry and batch import of historical meeting notes/memos. Add document parsing later as needed.
- Implement `extractAssertions(document)` with the Claude provider port: distinguish facts, observations, beliefs, unknowns, decisions and reconsideration conditions.
- Require source spans and author attribution. Write proposed assertions first; let partners verify critical interpretations.
- Implement hybrid retrieval: exact CRM filters + structured assertions + full-text search; only add embeddings/vector search if recall tests justify it.
- Implement `answerMemoryQuestion(question, asOf?)` using retrieved evidence. Return quoted/referenced internal sources and uncertainty.

**Done when:** “Why did we pass on X?”, “What did Partner B say?”, and “What did we know as of March?” are answered correctly on a blind test of historical deals.

### Step 3 — Versioned thesis and baseline assessment

- Create structured `ThesisVersion` including hard constraints (stage, geography, check size, excluded sectors), soft rubric dimensions, weights, and hypotheses.
- Partners approve changes before a new thesis version becomes active.
- Implement deterministic score calculation separate from LLM-based evidence extraction. Return independent dimensions: **thesis fit**, **opportunity quality**, **deal readiness**, **evidence coverage**.
- Save the exact `evidenceSnapshotId`, rubric/model version, per-dimension evidence, unknowns and explanation.
- Differentiate not-eligible from low-scoring; both should be inspectable.

**Done when:** Replaying the same frozen evidence, extracted features and thesis version yields the same result; partner can inspect why the model ranked a deal.

### Step 4 — Feedback and continual learning (first-class capability)

- Add a partner feedback widget with explicit fields: action (`meet/watch/pass`), criterion correction, factual correction, rationale, deal-specific constraints, and condition to revisit.
- Every feedback event references a particular assessment and partner, not just the current deal state.
- Implement **feedback routing**:
  - Research correction → evidence/extraction improvement, not thesis weights.
  - Quality or fit disagreement → criterion calibration or partner preference.
  - Valuation/timing/portfolio constraint → deal context, not founder-quality penalty.
  - Source lead rejected as irrelevant → source/query ranking feedback.
  - New external milestone → monitoring/reconsideration feedback.
- **Learning v1:** Retrieve analogous historical cases and apply approved partner corrections; do not retrain a model yet.
- **Learning v2:** Train a small, inspectable pairwise-ranking/preference model after collecting enough consistent feedback; retain the explicit thesis as a prior and compare per partner and fund-level rankings.
- **Learning v3:** Evaluate actual future outcomes separately (milestones, fundraising, returns), allowing for selection bias and delayed labels.
- Use a **champion/challenger** promotion gate: train candidate → chronological holdout test → compare against previous and thesis-only baselines → partner approval → activate version → monitor drift/rollback.

**Done when:** A corrected criterion or partner preference produces a targeted, explainable change in a *future* case without rewriting older scores or automatically changing fund policy.

### Step 5 — Deep founder/company research

- Inputs: founder name + identifiers/URLs, or a startup website. Resolve identity first; request disambiguation if conflicting people cannot be distinguished.
- Research founder *independently* of the startup: previous ventures, execution evidence, employment history, technical output, publications, founder-market fit signals.
- Research startup: product, competition, market, users, known traction, funding status, legal entity, timeline and unanswered diligence questions.
- Build a research planner, source adapters, crawler/extractor, claims verification pass and structured dossier generator.
- Save raw references, timestamps, unknowns and conflicts; use cache/TTL and incremental refresh rather than rerunning whole profiles.
- Prefer direct official APIs and owned adapters. Commercial Harmonic/Evertrace are optional data inputs, not inference authorities.

**Done when:** Ten challenging founder/company examples produce high-precision verified profiles with correct identity attribution and links to supporting sources.

### Step 6 — Monitoring and reconsideration

- A native Twenty cron selects watchlisted deals and pending revisit conditions; small batches call source adapters.
- Diff evidence snapshots and determine if any material change addresses or contradicts the original pass reason.
- Alert only when a specified condition appears met or a sufficiently meaningful novelty arises. Mark *reported vs independently verified* evidence clearly.
- Write a new assessment and recommendation event without editing the past decision.

**Done when:** The system catches a simulated customer/launch/funding milestone and explains exactly which prior concern it affects, with a verifiable source.

### Step 7 — Autonomous sourcing and source learning

- Use thesis-driven query generation to search direct adapters: GitHub, arXiv/OpenAlex, Hacker News, sites/RSS, YC/registries; optional Harmonic/Evertrace.
- Cheap-first pipeline: query → candidate normalization → dedupe → deterministic filters → identity research → expensive enrichment → scoring → watchlist.
- Track per-source yield (`candidates`, `unique`, `qualified`, `met`, `passed`) and compute value per unit of effort/API cost.
- Partner acceptance/rejection informs the *sourcing* ranker, without contaminating global founder-quality judgments.
- Persist source cursor and per-candidate idempotency key; throttle source APIs and support catch-up runs.

**Done when:** Two independent first-party adapters repeatedly surface new, relevant founders and the dashboard explains why each was added.

### Step 8 — Full investment workspace

- Native Twenty deal pipeline stays central; add record widgets for founder intelligence, cited scorecards, partner feedback, history and recommendations.
- Add dashboard cards for changed deals, new top-ranked founders, decisions requiring review, pending conditions, and model disagreements.
- Add one-click meeting brief and investment memo generation, always traceable to the current research snapshot.
- Keep warm-intro and relationship intelligence optional; do not transmit fund communications to external providers without appropriate consent.

**Done when:** The fund can run discovery-to-decision and revisit workflows from Twenty without losing institutional reasoning or relying on a vendor-owned proprietary score.

---

## 6. Twenty UI customization plan

**Reuse native UI** for People/Companies, opportunities, Kanban pipeline, list/search/filter, activity notes, tasks, navigation and workspace settings.

**Build targeted React front components** only where investor-specific interactions cannot be represented clearly with ordinary Twenty fields/views:

| Component | Where it appears | Minimum behavior |
|---|---|---|
| `InvestmentHistoryPanel` | Opportunity record | Timeline, decisions, pass reasons, partner attributions, revisit conditions |
| `FounderIntelligencePanel` | Person / Company record | Research summary, links, verification status, open questions |
| `InvestmentScorecard` | Opportunity record | Scores by criterion, evidence citations, version, confidence and unknowns |
| `PartnerFeedbackForm` | Opportunity record / action | Submit corrected facts, opinions, decisions, rationale, revisit conditions |
| `ThesisEditor` | App settings or dedicated page | Draft, compare, approve and activate thesis versions |
| `RecommendationsDashboard` | Twenty dashboard | New candidates, changed deals, revisit alerts, disagreement review |

**Implementation rules:** UI widgets import shared types, invoke thin application handlers and display the returned view models; they do not themselves run research or train models. Reuse Twenty components/design tokens where available. Use stable IDs and accessible record links.

**Sandbox risk:** Twenty front components currently execute using a sandboxed Remote DOM/partial DOM. Verify required charts, large tables, file uploads, rich text, complex editing and navigation in the Step 0 spike. Only move a truly unsupported advanced screen to a standalone frontend after a documented limitation; do not fork the whole CRM.

---

## 7. Workflow orchestration and execution logic

Twenty is the **control plane**. Domain packages implement the work. Start with native cron, workflow actions, Logic Functions, and database-event triggers.

| Event / trigger | Thin Twenty handler | Core package operation | Result |
|---|---|---|---|
| New opportunity | `onDealCreated` | ensure links / establish identity | Initialized deal state |
| Meeting notes added | `onInteractionSaved` | `memory.extractAssertions` | Proposed facts, beliefs and questions |
| Partner feedback submitted | `onFeedbackCreated` | `feedback.classify`, `learning.record` | Versioned correction + queued evaluation flag |
| Decision marked pass | `onDecisionRecorded` | `memory.recordDecision` | Reasons + explicit revisit conditions |
| Research requested from widget | `runResearch` | `research.executePlan` | Evidence snapshot and dossier |
| Daily discovery cron | `discoverCandidates` | `sourcing.runBatch` | Dedupe candidates and source cursor |
| Daily/weekly monitoring cron | `refreshWatchlist` | `monitoring.detectChanges` | New evidence and potential revisit alerts |
| Periodic candidate-model evaluation | `evaluatePreferences` | `evaluation.replay` | Challenger metrics for partner approval |
| Thesis approved | `onThesisApproved` | `thesis.activateVersion` | New active version; future assessments use it |

### Required operational safeguards

1. **Bounded batches:** No one giant cron invocation. Persist a cursor, limit per-run work and resume on later ticks.
2. **Idempotency:** Give each logical job an idempotency key derived from event ID + operation + target/version. Duplicate delivery must not duplicate decisions or billing.
3. **Explicit state machine:** `pending → running → succeeded/failed → retry`, with attempt count, heartbeat/checkpoint and last error. Do not assume exactly-once delivery.
4. **Rate limits and budgets:** Source-specific token buckets, API quotas, research cost caps and concurrency ceilings.
5. **Failure isolation:** A failed source refresh cannot corrupt a CRM record or prevent unrelated queries.
6. **Backfills:** Manual re-run by time window and source; no data lost if a cron run is missed.
7. **Observable work:** Record job durations, error categories, data yield, model/token costs and result links.
8. **Portability:** Handlers call pure package entrypoints; migration to a standalone TS worker later changes only the trigger adapter.

**Extraction threshold:** Add Cloud Run Jobs / a separate queue/worker only if tests show Twenty cannot satisfy required task duration, concurrency, durability, observability or cost. The same `@vc/*` packages then run outside Twenty without rewrites.

---

## 8. Thesis, scoring, learning and evaluation internals

### 8.1 Thesis representation

Separate **hard eligibility gates** from **weighted preferences** and **qualitative hypotheses**. A stage-ineligible company can be excellent yet not actionable for the fund. Maintain versioned global thesis plus optional partner-specific adjustment. Approval is required for fund-wide policy change.

```yaml
# Illustrative, not the fund's actual thesis
version: 1
eligibility:
  stages: [pre_seed]
  sectors: [ai_infrastructure, devtools, enterprise_ai]
  geographies: [IN, US]
preferences:
  founder_execution: 0.25
  founder_market_fit: 0.25
  market_opportunity: 0.20
  traction: 0.15
  execution_velocity: 0.15
hypotheses:
  - 'Distribution advantage matters for enterprise AI.'
```

### 8.2 Assessment contract

Given `(deal, thesisVersion, evidenceSnapshot, modelVersion)` return:

- `eligibility`: pass/fail/unknown + failed hard constraints;
- `thesisFit`: 0–100 rubric score;
- `opportunityQuality`: 0–100 evidence-based rubric score;
- `dealReadiness`: 0–100 timing/actionability score;
- `evidenceCoverage`: coverage, missingness and uncertainty **not** a probabilistic prediction;
- component-level reasons, sources, contradictory observations, missing questions and recommended next diligence step.

A weighted rubric may be calculated as `Σ(w_i × x_i) / Σ(w_i)` **over explicitly evidenced components**, but keep missing evidence and its effect on confidence visible. Do not let omitting weak or missing criteria inflate scores silently. Use a documented prior/missingness policy and show both coverage and adjustments.

### 8.3 Feedback taxonomy and learning loop

```text
Frozen evidence + thesis version
           |
           v
  Explainable assessment
           |
           v
  Partner decision + correction
           |
       feedback router
      /      |       \
 factual  deal-state  preference
  fix       reason     signal
      \      |       /
           v
  Candidate update + tests
           |
   chronological holdout
           |
     partner approval
           |
   new model/rubric version
           |
     next assessments
```

**Learning tiers:**

1. **Immediate:** Correct individual evidence and retrieve analogues from previous deals; persist feedback. Does not require training.
2. **Fund preference model:** Once enough consistent comparisons exist, fit a regularized ranking model (e.g. pairwise logistic / Bradley–Terry style) on structured criteria, initialized/regularized around thesis weights. Maintain per-partner and fund-level views. Can be implemented in TypeScript.
3. **Outcome learning:** Introduce external outcomes as a separate target only when the observation window, censoring and selection bias can be modeled responsibly. Subsequent fundraising is not a realized return.

**Model promotion:** Candidate update → temporal replay → compare with current champion and thesis-only baseline → inspect subgroup failures and disagreement cases → approval → version activate or rollback. Persist full training/config metadata and predictions. Never auto-retrain from feedback that merely reflects timing, allocation or pricing constraints.

### 8.4 Evaluation protocol

| System capability | Measurements |
|---|---|
| Memory extraction | Correct claim attribution, citation/span precision, decision reason completeness |
| Historical question answering | Grounded recall, as-of-date accuracy, contradiction handling, abstention |
| Identity resolution | False merges, missed links, accuracy on same-name founders |
| Research | Verified-fact precision, key facts found, source quality, latency/cost |
| Scoring | Ranking agreement, rubric consistency, explanation correctness, missingness |
| Feedback learning | Improvement vs frozen baseline on held-out chronologically later decisions |
| Monitoring | Material-change alert precision and condition-match recall |
| Sourcing | Qualified **previously unknown** founders per analyst-hour and cost |

Historical evaluation must use evidence available at the historical date and avoid random splitting repeat observations of the same company across train/test. Distinguish predictions of partner interest, diligence progression, actual investment and long-term outcomes; these are not interchangeable.

---

## 9. Security, governance and data-rights

- Permissions: enforce least-privilege access for private deal notes, partner assessments, investment committee materials and sensitive founder information. Test APIs, widgets, exports and records, not only UI visibility.
- Raw documents: use Twenty-supported file storage initially; use GCS for large source files or archival/versioned snapshots if necessary. Encrypt data and define retention/deletion rules.
- Provenance: retain original document/URL, retrieval date, source license and source-specific redisplay/export restrictions; preserve confidential vs public classification.
- Consent: ingest email, calendars, meeting recordings and Slack only with appropriate fund approval and compliance review.
- Social scraping: prefer official/authorized APIs; do not assume LinkedIn or X automated scraping is permitted.
- Secrets: store provider keys in approved server-side secrets/config; never embed them in front components.
- Auditability: persist actor, time, reason, source and version for significant decisions and learned policy changes. Keep an independent append-only mechanism if Twenty customization cannot guarantee this.
- Copyright/licensing: open-source Scout was publicly inspectable without a declared license in the previous review; study architecture, but do not copy its code absent permission. Review Twenty AGPL/commercial-feature implications before modifying or redistributing its core.
- Investment safety: numerical scores are **rankings**, not promises of returns or meaningful investment success probabilities without separately validated calibration.

---

## 10. Build checkpoints and architectural escape hatches

| Decision | Default | Switch when |
|---|---|---|
| Scheduling | Twenty cron/workflows | Missing reliability, duration, queues or scaling requirements |
| Business logic | Portable TypeScript packages | Never make Twenty SDK a core dependency |
| Knowledge persistence | Twenty custom objects | Append-only/temporal invariants, permissions or query scale require first-party DB |
| Semantic retrieval | Structured queries + full-text | Empirical memory recall justifies pgvector |
| Graph relationships | Existing relations + query logic | Complex multi-hop workload warrants dedicated engine |
| External research data | Direct APIs/web | Commercial vendor yields meaningful incremental coverage at acceptable terms |
| UI | Twenty record widgets / dashboards | Documented sandbox limitation for a required complex view |
| ML training | Simple interpretable TS models | Specialized training need makes a separate runtime worthwhile |

### Outstanding product inputs (not yet decided)

- Exact fund stage, sector/geography thesis, check size, ownership and negative screens.
- Historical corpus availability and permissions (past deals, meeting notes, pass decisions, IC memos).
- Whether the connected Twenty Cloud workspace supports the remaining permissions, widgets, triggers and Logic Function runtime requirements.
- Whether the fund's compliance policy permits external enrichment and LLM processing of internal documents.
- How much feedback constitutes enough evidence to promote learned preferences.

### First finished deliverable

**A Twenty-native VC deal and decision ledger**, backed by separately importable `@vc/domain` / `@vc/memory` TypeScript packages. A partner can open a founder/company/deal record, capture multiple opinions and meeting notes, record an explained pass/invest/watch decision, set revisit conditions, and view the complete history. Step 0 proves the extension runtime and storage constraints before committing to it for AI workloads.

---

## 11. Software references and product inspirations


These are **reference implementations, competitors, sources, or UI/workflow inspirations** discussed during planning—not committed dependencies. The selected foundation is **Twenty as CRM/UI/trigger runtime + independently packaged TypeScript intelligence logic**. In particular, the proprietary memory, investment reasoning, and feedback loop must not depend on a vendor's scoring system.

### A. CRM foundations and VC deal-management workflows

| Software | Link | What to borrow or benchmark | Decision for this project |
|---|---|---|---|
| **Twenty CRM** | [Website](https://twenty.com/) · [GitHub](https://github.com/twentyhq/twenty) | Flexible people/companies/deals, custom objects, pipelines, record pages, workflows, APIs, self-hosting | **Selected foundation**. Extend, rather than fork, unless a necessary extension is blocked. |
| **OpenDealflow** | [GitHub](https://github.com/clawnify/OpenDealflow) | VC-specific pipeline, founders and startups, mandatory pass reasons, warm introductions, referral attribution, activity timeline, agent-ready API | **Design inspiration** for Twenty custom entities and deal views; not a second CRM. |
| **Portfolio by Hemrock** | [GitHub](https://github.com/tdavidson/reporting) | Full investment lifecycle: inbound screening, diligence, investment memos, portfolio management, fund/LP reporting | **Workflow inspiration** for later expansion. Source repo is `tdavidson/reporting` (the project is called *Portfolio*). |
| **Affinity** | [Website](https://www.affinity.co/) | Relationship intelligence, automatic interaction capture, introductions, private-capital deal workflows | **UX/feature benchmark** for relationship history and warm intros. |
| **4Degrees** | [Website](https://www.4degrees.ai/) | Relationship-centric deal sourcing, relationship monitoring, diligence workflows, firm knowledge | **Workflow benchmark** for venture workflows and network intelligence. |
| **Edda** | [Website](https://www.edda.co/) | Venture dealflow, investment workflows, portfolio-management experience | **UX/workflow benchmark**. |
| **Intapp DealCloud** | [Website](https://www.intapp.com/) | Institutional-grade private-capital deal management, permissioned workflows, reporting | **Enterprise design reference** for governance and investment-committee operations. |
| **Attio** | [Website](https://attio.com/) | Adaptable CRM schema, automations, relationship records, clean interface; used in VC workflows | **UX/customization benchmark**; not the chosen CRM. |
| **Zapflow** | [Website](https://www.zapflow.com/) | Investment pipeline, due diligence, portfolio and stakeholder workflows | **Workflow benchmark**. |
| **Carta / Carta LP tools** | [Website](https://carta.com/) | Fund-side LP relationships and fundraising administration | **Adjacent reference only**; distinguish LP fundraising from *investor-side startup sourcing*. |
| **Juniper Square** | [Website](https://www.junipersquare.com/) | LP/investor relations, fundraising and fund operations | **Adjacent reference only**, not part of the first-party investment discovery engine. |

### B. Founder discovery, market intelligence, and automated VC sourcing

| Software | Link | What to borrow or benchmark | Decision for this project |
|---|---|---|---|
| **Evertrace** | [Website](https://www.evertrace.ai/) · [Data sources](https://www.evertrace.ai/data-sources) | Early/pre-formation founder detection, multi-source change signals, company-formation and domain signals, founder watchlists | **Optional source adapter** and benchmark for discovery recall. Never make its founder score authoritative. |
| **Harmonic** | [Website](https://harmonic.ai/) · [VC solutions](https://harmonic.ai/solutions/vc) | People and startup enrichment, identity resolution, company monitoring, database-backed search | **Optional source adapter** and enrichment benchmark, with contracts/retention rights reviewed. |
| **Harmonic Scout** | [Product](https://harmonic.ai/scout) | AI research tasks, natural-language investment research, scheduled sourcing, cited company/meeting briefs | **Agent benchmark**—assess output quality, cost, and accuracy against our own research engine. **Not the same as the OSS Scout project below.** |
| **Open-source Scout (alantgoff/Scout)** | [GitHub](https://github.com/alantgoff/Scout) | Thesis-to-query generation, X/GitHub/HN/arXiv/YC/RSS/SEC discovery, cheap-first filtering, identity reconciliation, scoring and adversarial verification, scheduled runs, memos, historical evidence backtests | **Architecture inspiration** for discovery and scoring; primarily startup-first. Its public repo has no declared license in our review—**do not copy code without permission/license clarification**. |
| **Dealroom** | [Website](https://dealroom.co/) | Startup/company and funding intelligence, market mapping, commercial data coverage | **Potential licensed enrichment source** and market-map benchmark, not a core dependency. |

### C. Research agents, evidence extraction, and entity resolution

| Software | Link | What to borrow or benchmark | Decision for this project |
|---|---|---|---|
| **GPT Researcher** | [GitHub](https://github.com/assafelovic/gpt-researcher) | Automated research planning, multi-source collection, citation-bearing reports | **Reference/benchmark** for founder deep research; evaluate before borrowing implementation. |
| **STORM** | [GitHub](https://github.com/stanford-oval/storm) | Research-question generation and synthesis of structured, sourced reports | **Research design inspiration**, particularly breadth and coverage evaluation. |
| **Open Deep Research (LangChain)** | [GitHub](https://github.com/langchain-ai/open_deep_research) | Configurable agentic research orchestration | **Architectural reference only**; previously noted as archived. Avoid runtime/framework dependence without a specific reason. |
| **Crawl4AI** | [GitHub](https://github.com/unclecode/crawl4ai) | Site crawling and extraction of LLM-friendly structured/Markdown content | **Optional self-hosted library** if our direct TypeScript crawler proves insufficient. |
| **Dedupe (dedupe.io)** | [GitHub](https://github.com/dedupeio/dedupe) | Record linkage and fuzzy entity deduplication | **Optional library** for founder/company identity resolution; test on hard collisions first. |

### D. Data and workflow integration sources mentioned

These are **inputs**, not products that should own the fund's memory. Prefer direct official APIs, licensed access and stored source provenance.

| Source / integration | Reference | Intended use |
|---|---|---|
| **GitHub** | [REST API](https://docs.github.com/en/rest) | Founder projects, repositories, organization associations, activity and OSS adoption signals. |
| **arXiv** | [API](https://info.arxiv.org/help/api/index.html) | Papers, author research, research-to-startup signals. |
| **OpenAlex** | [API](https://docs.openalex.org/) | Authors, papers, institutions and research relationships. |
| **Hacker News** | [API](https://github.com/HackerNews/API) | Launch posts, technical discussion and founder discovery. |
| **Product Hunt** | [Website](https://www.producthunt.com/) | New product launches; integrate only through authorized access. |
| **Y Combinator directory** | [Companies](https://www.ycombinator.com/companies) | Startup/founder discovery and accelerator cohort signals. |
| **SEC EDGAR** | [Data access](https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data) | Public US filing and Form D signals. |
| **Public company registries** | [UK Companies House API](https://developer.company-information.service.gov.uk/) | Incorporation/filing signals, depending on geography. |
| **RSS / company websites** | Publisher feeds and official sites | Announcements, product changes, hiring, press and primary-source statements. |
| **LinkedIn** | [Website](https://www.linkedin.com/) | Background research and professional identity when licensed/authorized; no unauthorized scraping assumption. |
| **Gmail / Google Calendar / Slack** | [Gmail API](https://developers.google.com/workspace/gmail/api/guides) · [Calendar API](https://developers.google.com/workspace/calendar/api/guides/overview) · [Slack API](https://api.slack.com/) | Consent-based capture of fund communications, meetings, decisions and notifications. |
| **Claude API** | [Documentation](https://docs.anthropic.com/) | Planned model provider for extraction, analysis, research and memo synthesis; accessible through our own provider interface. |

### E. What we take from each category

- **From Twenty:** a capable, customizable CRM foundation rather than rebuilding CRM primitives.
- **From OpenDealflow, Affinity, 4Degrees and DealCloud:** investor-specific workflows, relationship intelligence, and explainable pass/decision history.
- **From Harmonic, Evertrace and Dealroom:** breadth and freshness of market data, with vendor data isolated behind replaceable adapters.
- **From open-source Scout:** practical autonomous discovery, low-cost gating, scoring transparency, adversarial verification and recurring monitoring.
- **From GPT Researcher, STORM, Open Deep Research, Crawl4AI and Dedupe:** research orchestration, source grounding, web extraction and reliable identity matching.
- **What remains ours:** longitudinal institutional memory, fund-specific thesis interpretation, partner feedback, versioned scoring/ranking, historical replay, learning evaluation, and decision-change explanations.

**Adoption rule:** Inspiration does not imply use. For each candidate dependency, validate security, maintenance, license, data retention rights, API limitations, and measurable added value before integrating it.


### F. Implementation documentation (Twenty platform)

| Reference | Link | Why it matters |
|---|---|---|
| Twenty Apps: data model | [Objects, fields and relations](https://docs.twenty.com/developers/extend/apps/data/overview) | Declare VC records and add fields to native Twenty entities |
| Twenty Logic Functions | [Triggers and server-side TypeScript](https://docs.twenty.com/developers/extend/apps/logic/logic-functions) | HTTP, cron, event triggers and workflow/tool actions |
| Twenty Front Components | [React UI extension](https://docs.twenty.com/developers/extend/apps/layout/front-components) | Record-page/dashboard widgets, sandbox limitations |
| Twenty App operations | [Build, test and deploy](https://docs.twenty.com/developers/extend/apps/operations/overview) | Deploy/upgrade a Twenty App and test against a real server |
| Twenty GitHub source | [twentyhq/twenty](https://github.com/twentyhq/twenty) | License and supported-extension/version compatibility checks |

**Reference status:** Third-party capabilities and pricing change. Before implementation, re-check each source's current API contract, authentication, quotas, commercial rights, license and retention terms. The repository examples and conceptual code in this plan are *architectural patterns*, not a guarantee that a given Twenty version supports every proposed UX or data invariant.

---

**North star:** *The platform does not just remember that we passed. It can explain why we passed, what would change our mind, what actually changed, and how feedback should alter future sourcing and rankings—without losing evidence or human accountability.*
