# Agent instructions

## Approval and scope

- Read `README.md` and `CONTRIBUTING.md` before work.
- Follow the user's breadth-first direction: establish a simple connected workflow before deepening individual features. Implement one approved scope at a time.
- Before each implementation action, present its scope, expected result, and verification method. Wait for the user's approval before making changes.
- Complete the approved action and its necessary checks. Report the result, then present the next action for approval.
- An approval covers only the stated scope. Do not start later stages or add unrelated infrastructure.
- Use clear, simple English. Separate verified behavior from plans and untested assumptions.

## Architecture

- Keep Radar standalone. Prioritize the Scout CLI and local SQLite ingestion. Use the existing Next.js app for future UI work.
- Keep reusable domain logic in independent TypeScript packages with explicit inputs and dependencies.
- Use root Yarn workspace commands for the active packages.
- Add packages and data objects only when the current capability requires them.

## Scout

- Scout discovers candidate leads from public sources and returns the evidence links. Keep source adapters and discovery commands in `packages/scout`. Run them with `yarn workspace @boldcap/scout <source>`. ICML and NeurIPS use annual editions selected by conference year.
- Scout discovery runs on demand and returns signals with the people associated with each signal. Ingest the output explicitly through `@boldcap/ingestion`. Keep conference discovery in the Scout CLI.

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
