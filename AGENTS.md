# Agent instructions

## Approval and scope

- Read `README.md` and `CONTRIBUTING.md` before work.
- Follow the user's breadth-first direction: establish a simple connected workflow before deepening individual features. Implement one approved scope at a time.
- Before each implementation action, present its scope, expected result, and verification method. Wait for the user's approval before making changes.
- Complete the approved action and its necessary checks. Report the result, then present the next action for approval.
- An approval covers only the stated scope. Do not start later stages or add unrelated infrastructure.
- Use clear, simple English. Separate verified behavior from plans and untested assumptions.

## Architecture

- Use Twenty as the CRM, primary UI, permission system, and initial trigger runtime.
- Keep Twenty SDK imports and record mappings in the Twenty App and adapters.
- Keep reusable domain logic in independent TypeScript packages with explicit inputs and dependencies.
- Use supported Twenty APIs. Do not write directly to undocumented Twenty tables.
- Use root Yarn workspace commands. `apps/investment-decisions` is deployable; `apps/twenty` is a partial imported baseline and must not be applied. Preserve `--no-prune` on metadata plans and deployments.
- Add packages and data objects only when the current capability requires them.
- Verify the selected Twenty release, SDK compatibility, workspace bundling, and runtime limits before relying on them.
- Add separate storage, workers, or UI only for a measured requirement that the supported Twenty extension cannot meet.

## Scout and Founder Review

- Scout discovers candidate leads from public sources and returns the evidence links. Keep source adapters and discovery commands in `packages/scout`. Run them with `yarn workspace @boldcap/scout <source>`. ICML and NeurIPS use annual editions selected by conference year.
- Scout discovery runs on demand and requires neither profile enrichment nor CRM access. Founder Review uses the shared Scout adapters to browse leads and passes the discovery evidence into profile review when a user selects a candidate.
- Founder Review's `scout-import` CLI supports the arXiv and Hugging Face enrichment and approved CRM import workflow. Keep conference discovery in the Scout CLI.

## Evidence and human authority

- Keep person, company, and deal identities distinct.
- Preserve sources, attribution, uncertainty, and both when a fact applied and when the fund learned it.
- Preserve past decisions and assessments through new events or revisions. Do not silently rewrite history.
- Keep fund fit, founder quality, deal constraints, and missing evidence distinct.
- Models propose. Partners approve investment decisions, fund policy changes, and learned model promotions.
- Never assume editable custom records provide an immutable audit log.

## Verification and secrets

- Do not write or add tests. Remove tests introduced during this work. Verify changes with type checking, lint, builds, and manual inspection as appropriate.
- Run checks appropriate to the approved change and state any verification limits.
- Use synthetic or redacted fixtures until access to confidential material is approved.
- Keep credentials in server-side configuration. Do not include them in source, browser components, logs, prompts, or commits.
- Before a commit, inspect the staged files for unintended changes and credentials.

## Current documentation with Context7

Use the `ctx7` CLI for current documentation whenever work involves library, framework, SDK, API, CLI tool, or cloud service syntax, configuration, migration, setup, or library-specific debugging. Prefer it over web search for library documentation. Do not use it for general programming concepts, business logic debugging, code review, or refactoring alone.

1. Resolve the official library name with `npx ctx7@latest library <name> "<full question>"`.
2. Select the best match by exact name, relevance, source reputation, snippet count, and benchmark score.
3. Fetch documentation with `npx ctx7@latest docs <libraryId> "<full question>"`.

Call `library` first unless the user supplies an ID in `/org/project` format. Use a version-specific ID from the results when needed. Run at most three commands per question. Never include credentials or other sensitive data in queries.

Run Context7 requests outside the default sandbox when the execution environment permits it. If DNS or network resolution fails in a sandbox, rerun outside it rather than retrying inside. Follow the active execution environment's permission rules.

If a quota error occurs, report it and suggest `npx ctx7@latest login` or the `CONTEXT7_API_KEY` environment variable. Do not silently fall back to training data.
