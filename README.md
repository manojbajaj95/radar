# VC Investment Intelligence

Boldcap's internal investment intelligence system, extending the existing Twenty Cloud workspace at [boldcap.twenty.com](https://boldcap.twenty.com). People are first-class records; a company or investment opportunity is optional.

The goal is to connect founder discovery, source-backed research, fund assessment, partner decisions, institutional memory, and monitoring. Models propose; partners decide.

## Current implementation

- `apps/investment-decisions`: the deployable Twenty app. Person statuses (New, Meeting, Watching, Pass), GitHub and X fields alongside native LinkedIn, a status board, and attributed Person/deal decisions with required rationale and history.
- `packages/domain`: SDK-independent decision logic and shared TypeScript contracts for subjects, evidence, thesis/assessments, feedback, and job execution. The new contracts do not create storage or implement those future capabilities.
- `packages/research`: standalone batch person enrichment using Parallel, with citations, confidence, and automatic field selection rules.
- `packages/scout`: on-demand discovery. Run `yarn workspace @boldcap/scout <source>` from the repository root. Each JSON result has a `signal` with its canonical URL, source, and `extra` metadata, plus a `people` array of the people the source associates with it.
  - `arxiv` lists all matching papers in the latest dated Computer Science edition across the eight Scout categories.
  - `hugging-face-papers [YYYY-MM-DD]` lists the selected daily edition by upvotes. The date defaults to today.
  - `icml [YYYY]` and `neurips [YYYY]` list public accepted main-track papers and their named authors from the annual conference catalogs. The default edition is 2026.
  - `hacker-news` lists Show HN and Launch HN stories from the past 24 hours, including posts with only a discussion link.
  - `github-prs` lists pull requests opened in the past 24 hours and still open across the 20-repository watchlist. Each result includes the author's GitHub profile and the PR link. Public requests work without credentials. Set `GITHUB_TOKEN` locally if you need a higher API quota.
  - `github-trending` lists first recorded repositories from GitHub’s all-language Daily Trending list, with all eligible contributors listed for each repository. It checks [GitStock daily snapshots](https://gitstock.org/docs/trending) from each repository’s creation date, skips repeats and incomplete history, and filters bot, agent, and unnamed accounts. The result can be empty. Earlier appearances between archive captures may be missed.
  - `trendshift <topic-slug>` lists the repository cards in the public topic page’s current snapshot. Try `ai-infrastructure` or `llm-inference`.
- `apps/twenty`: a partial pull of the workspace's pre-existing Custom app. It is a reference baseline, excluded from the root workspaces and deployment commands. **Do not apply it.**

Memory extraction/retrieval, thesis scoring, feedback processing, monitoring, and scheduled sourcing are not implemented yet. Native status/stage edits can bypass the decision form; validation rules remain deferred. Decision history has application protections, not an independently immutable audit store.

Manually verified on 18 November 2026: Person and Deal saves, actor/time/rationale readback, retry without duplicate decisions, and a complete browser save. The browser check caught and resolved sandbox incompatibilities in the decision picker and UUID generation. This verifies the signed-in user's flow; broader role isolation and scheduled/long-running execution remain unverified.

## Local Scout ingestion

Run these commands from the repository root:

```sh
yarn workspace @boldcap/scout arxiv | yarn workspace @boldcap/ingestion ingest
yarn workspace @boldcap/ingestion review --limit 10
```

Scout fetches JSON on demand. The explicit ingest command saves it to `.local/radar.sqlite`. Pass a JSON file to `ingest` to replay a saved batch, or use `--db path` on either command to select another database.

Ingestion matches GitHub, LinkedIn, and ORCID profile links by their normalized identifiers. It links observations to existing People and creates a Person with status `new` when a recognized identifier has no owner. Each source observation stays with its signal. Name-only observations and profiles whose identifiers point to different People appear in the read-only review queue. Use `review --signal <url>` to inspect the evidence for a particular result.

## Development setup

Use Node **26.8.1**, Corepack, and Yarn **4.18.1**. The CLI, Twenty SDK, client SDK, and UI are pinned to **2.59.0**. With Node installed through your version manager:

```sh
nvm use
corepack enable
yarn install --immutable
```

For fnm, use `fnm use` in place of `nvm use`. All commands below run from the repository root. There is one root lockfile; `@boldcap/domain` is linked using `workspace:*`, so domain edits are used directly without reinstalling a copied package.

```sh
yarn typecheck
yarn lint
yarn build
yarn check
```

`check` runs type checking, lint, and the actual Twenty app build. No tests or test tooling are maintained.

Twenty 2.59 requires an app-local lockfile. The root CLI wrapper temporarily copies the canonical root lockfile into the app and removes it when the command exits; it is not a second dependency resolution. Use the root build/plan/deploy commands rather than invoking those CLI operations directly inside the app. If a hard interruption leaves the derived file behind, remove `apps/investment-decisions/yarn.lock` before the next operation.

The app limits dependency hoisting to its workspace because Twenty's client generator expects `twenty-client-sdk` in the app's own `node_modules`.

For an explicitly approved manual API check, `yarn decision:exec --payload @payload.json --json` invokes the deployed decision function as the signed-in user. This is a write operation: use clearly labelled synthetic subjects, never a real founder as verification.

## Workspace access and deployment

Authenticate locally when needed:

```sh
yarn twenty auth login --url https://boldcap.twenty.com --name boldcap --use
yarn twenty auth status --remote boldcap
yarn plan
yarn deploy
```

`plan` builds and previews remote metadata changes without applying them. `deploy` runs `check`, then applies only `apps/investment-decisions` to the `boldcap` remote. Both preserve remote entities with `--no-prune`; deletion auto-approval is not enabled. Review the plan before deployment. These root commands deliberately reject app path and remote overrides.

Twenty CLI credentials remain in its local configuration. Do not copy tokens into the repository or front components. The decision flow requires no external-source credentials.

## Person enrichment

Call `enrichPeople` from `@boldcap/research` on the server and supply `PARALLEL_API_KEY` through server-side configuration. Each row can use any combination of name, LinkedIn URL, X or GitHub handle or profile URL, personal website, and company as an identity hint. Use `handle` when the platform is unknown. The function returns one result per input in the same order, with identity status, findings, conflicts, and available citations and confidence.

### Run enrichment from Twenty

Set **Parallel API key** in **Settings → Apps → Investment Decisions → Variables** in the Boldcap workspace. Open a Person, choose **Enrich Person**, and start research. The background job saves one entry to the Person’s native **Notes** tab, then fills eligible profile fields. Reopen the action to see the outcome. Reopening an older, saved result also queues writeback using the research previously retained for that result.

For batch submission, run the commands below from the repo root with a signed-in `boldcap` CLI remote. Replace `PERSON_UUID` with the ID from a Twenty Person record URL.

```sh
yarn enrichment --payload '{"action":"queue","personIds":["PERSON_UUID"]}' --json
yarn enrichment --payload '{"action":"status","personIds":["PERSON_UUID"]}' --json
```

Queue and status accept up to 20 Person IDs. The job starts on demand and checks Parallel in the background about once a minute for up to 15 minutes. It records the attempt before submitting, so an uncertain submission or a failed run cannot automatically resubmit the person. A blank Personal Website has no effect on retry eligibility.

Writeback requires a high-confidence identity match and a high-confidence, cited, undisputed value for each blank field. Eligible fields are `name`, `jobTitle`, `linkedInUrl`, `x`, `github`, and `websiteUrl`. Existing values are preserved. The app moves the Person to **Enriched** when it fills a field. The note records identity status, conflicts, additional findings, and source links and confidence where available. Ambiguous or unresolved results save a note only. The status response includes `noteId` and `filledFields` when writeback completes.

## Delivery direction

Go wide before deep: establish a simple connected founder → evidence → assessment → partner decision → retained feedback → revisit workflow, then deepen individual capabilities. Approve each concrete implementation scope before changes. Add infrastructure, packages, and persistent objects only when a working capability requires them.

Meeting forms remain deferred. Fund thesis criteria and provider configuration must be supplied before their respective integrations; the repository does not assume either.

- [Agent instructions](AGENTS.md)
- [Contribution guide](CONTRIBUTING.md)
- [License](LICENSE): proprietary; all rights reserved.
