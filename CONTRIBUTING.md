# Contributing

This is a private project. Access to the repository does not grant a license to distribute or reuse its contents. See [LICENSE](LICENSE).

## Before making changes

Read the [implementation plan](vc_investment_intelligence_plan.md) and [agent instructions](AGENTS.md).

Present one concrete action for approval. State the problem, intended changes, expected result, and verification method. Wait for approval, complete that scope, and report the result before starting another action.

## Implementation rules

- Follow the user's breadth-first direction: connect a simple working workflow before deepening individual features. Use the plan's capability breakdown as the reference.
- Deliver one approved, independently verifiable scope at a time.
- Add only the objects, packages, and infrastructure needed for the current capability.
- Keep domain logic separate from Twenty SDK types and persistence mappings.
- Use supported APIs and verify their contracts against the selected versions.
- Preserve evidence, decision history, partner attribution, and uncertainty.
- Require partner approval for investment decisions, fund policy changes, and model promotions.

## Development setup

Use Node 26.8.1 and Yarn 4.18.1 through Corepack. From the repository root, run `yarn install --immutable`, then `yarn check`. See [README.md](README.md) for authentication and deployment commands.

Maintain one root lockfile. Add reusable code under `packages/` and reference it using `workspace:*`. Keep local domain dependencies in the Twenty app's `devDependencies` so the SDK bundles their source rather than asking the cloud runtime to install workspace packages.

`apps/investment-decisions` is the deployment target. `apps/twenty` is an incomplete imported baseline and must not be applied. Run `yarn plan` and inspect the changes before `yarn deploy`; both use `--no-prune` against the named `boldcap` remote.

Do not commit credentials, private source documents, or unapproved fund data. Use redacted or synthetic data for development. Document required environment variable names with empty or safe example values.

## Verification

Do not write or add tests, test files, or test tooling. Verify with type checking, lint, builds, and manual UI/API inspection appropriate to the change. Use synthetic or redacted records for manual checks. Never manufacture a real investment decision as verification.

For each completed action, report:

- What changed and why.
- Which checks ran and their results.
- What remains unverified.
- The next proposed action and its acceptance criteria.

Documentation-only changes require review for accuracy, valid local links, and unintended content.

## Commits and review

Stage only intended files. Inspect the staged diff and check for credentials before committing. Use a short commit message that describes the result.

Pull requests should explain the problem, resulting behavior, relevant validation, and material limitations. State whether verification was local, against a test workspace, or in a deployed environment.
