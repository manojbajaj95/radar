# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Boldcap’s investment team uses Radar to discover founder leads, investigate what people have done, and decide whom to follow up with. Partners approve investment decisions and changes to fund policy.

## Product Purpose

Radar is Boldcap’s private, standalone investment intelligence workspace. It connects public signals to people and keeps the evidence, assessments, and human feedback available when the team revisits a lead. A successful review makes it possible to see who did what, inspect the sources, understand what remains uncertain, and pick up from the last decision.

## Positioning

Radar brings proactive scouting and on-demand founder research into the same People directory. A paper, launch, or contribution can start a lead. A public profile, professional introduction, or text-based deck can start the same research process in Chat. Both paths use evidence to resolve identity and attach findings to a Person record.

## Operating Context

- Scout collects public signals and records the people associated with each one. The team can run Scout from the CLI or from Signals, where saved evidence can be browsed by source and first-seen date.
- People shows saved profiles, linked signals, and review history. Reviewers explicitly mark a review as Seen or reopen it, with feedback recorded for the change.
- Chat can research a new lead or a saved Person, check the identity against existing records, and save a cited Meet, Watch, or Pass brief. The profile preserves earlier briefs for later review.

## Capabilities and Constraints

- Keep people, companies, and deals distinct. Attribute claims to the person or organization that did the work, and carry uncertainty forward when the evidence leaves identity or attribution unresolved.
- Keep the date a signal occurred distinct from the date Radar first saw it or linked it to a person. Preserve past assessments, decisions, and who made them as new evidence arrives.
- Meet, Watch, and Pass are research recommendations. Keep founder quality, fund fit, deal constraints, and missing evidence distinct. Partners control investment decisions, fund policy changes, and model promotions.
- Radar uses a shared SQLite store for saved people and signals. The web workspace requires an account, and public registration is closed. Meeting forms are deferred, and fund thesis criteria require separate input.

## Evidence on Hand

- Scout signals retain their source links and source observations. Saved research briefs cite supporting evidence and remain available in the Person’s review history. [Scout and research workflows](README.md)
- The current workspace provides [People](apps/radar/app/people/page.tsx), [Signals](apps/radar/app/signals/page.tsx), and [Chat](apps/radar/app/chat/page.tsx).

## Product Principles

- Start with the source. Make it easy to inspect the public work behind a claim and see how it was attributed.
- Resolve identity before combining records. Preserve leads and their evidence while identity is uncertain.
- Keep reviews revisitable. Retain prior evidence, assessments, and feedback when new information changes the next step.
- Connect the workflow before deepening individual features. A lead should be able to move from discovery through evidence, assessment, partner decision, feedback, and later review.
