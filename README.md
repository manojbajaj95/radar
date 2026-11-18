# VC Investment Intelligence

An internal investment intelligence system for a pre-seed VC fund, built on self-hosted Twenty with independent TypeScript packages.

The system will preserve what the fund learned, who held each view, why a deal progressed or was passed, and what new evidence could change a decision. Partners retain authority over investment decisions and policy changes.

## Status

Planning and repository setup. No application code or runtime has been installed.

The first product deliverable is a Twenty-native deal and decision ledger. A feasibility test must first confirm that the selected Twenty release supports the required extensions, permissions, and execution limits.

## Architecture

- Twenty provides CRM records, the main UI, permissions, and workflow triggers.
- A custom Twenty App adds investor forms, record panels, and adapters.
- Independent TypeScript packages contain memory, research, thesis, scoring, feedback, and learning logic.
- Twenty custom objects provide initial persistence through supported APIs.
- Claude and external data sources use replaceable interfaces.

Create packages and infrastructure only as an approved capability needs them. Runtime versions and the workspace manager will be selected during the feasibility work.

## Delivery order

0. Verify Twenty extension feasibility.
1. Build the deal CRM and decision ledger.
2. Add institutional memory ingestion and retrieval.
3. Add versioned thesis configuration and explainable scoring.
4. Add partner feedback and evaluated learning.
5. Add founder and company research.
6. Add monitoring and reconsideration.
7. Add discovery and sourcing learning.
8. Complete the investment workspace.

Each capability must work independently and pass its acceptance checks before the next starts. Present each implementation action for approval before making changes.

## Project documents

- [Architecture and implementation plan](vc_investment_intelligence_plan.md): product scope, data model, delivery stages, and acceptance criteria.
- [Agent instructions](AGENTS.md): rules for automated work in this repository.
- [Contribution guide](CONTRIBUTING.md): approval, implementation, and verification process.
- [License](LICENSE): proprietary; all rights reserved.
