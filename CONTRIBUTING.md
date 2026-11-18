# Contributing

This is a private project. Access to the repository does not grant a license to distribute or reuse its contents. See [LICENSE](LICENSE).

## Before making changes

Read the [implementation plan](vc_investment_intelligence_plan.md) and [agent instructions](AGENTS.md).

Present one concrete action for approval. State the problem, intended changes, expected result, and verification method. Wait for approval, complete that scope, and report the result before starting another action.

## Implementation rules

- Follow the delivery order. Prove Twenty extension feasibility before building the product on it.
- Deliver one independently working capability at a time.
- Add only the objects, packages, and infrastructure needed for the current capability.
- Keep domain logic separate from Twenty SDK types and persistence mappings.
- Use supported APIs and verify their contracts against the selected versions.
- Preserve evidence, decision history, partner attribution, and uncertainty.
- Require partner approval for investment decisions, fund policy changes, and model promotions.

## Development setup

No runtime, dependency manager, or application package is configured yet. Select compatible, pinned versions during the approved feasibility work. Add exact setup and check commands when those tools exist.

Do not commit credentials, private source documents, or unapproved fund data. Use redacted or synthetic data for development. Document required environment variable names with empty or safe example values.

## Verification

Use checks that demonstrate the changed behavior. Domain calculations should have deterministic tests. Persistence, triggers, permissions, and UI integration need checks against a real Twenty test workspace when introduced.

For each completed action, report:

- What changed and why.
- Which checks ran and their results.
- What remains unverified.
- The next proposed action and its acceptance criteria.

Documentation-only changes require review for accuracy, valid local links, and unintended content. Do not add tests that merely repeat the implementation.

## Commits and review

Stage only intended files. Inspect the staged diff and check for credentials before committing. Use a short commit message that describes the result.

Pull requests should explain the problem, resulting behavior, relevant validation, and material limitations. State whether verification was local, against a test workspace, or in a deployed environment.
