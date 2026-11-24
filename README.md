# Radar

Boldcap’s standalone investment intelligence system. The current workflow discovers people through public signals and stores both in local SQLite.

## Current implementation

- `packages/domain` defines the shared Zod schemas and TypeScript types for people and signals.
- `packages/ingestion` stores Scout signals and their people observations in SQLite and matches profiles by known identifiers.
- `packages/research` provides server-side person enrichment through Parallel.
- `packages/scout`: on-demand discovery. Run `yarn workspace @boldcap/scout <source>` from the repository root. Each JSON result has a `signal` with its canonical URL, source, and `extra` metadata, plus a `people` array of the people the source associates with it.
  - `arxiv` lists all matching papers in the latest dated Computer Science edition across the eight Scout categories.
  - `hugging-face-papers [YYYY-MM-DD]` lists the selected daily edition by upvotes. The date defaults to today.
  - `icml [YYYY]` and `neurips [YYYY]` list public accepted main-track papers and their named authors from the annual conference catalogs. The default edition is 2026.
  - `hacker-news` lists Show HN and Launch HN stories from the past 24 hours, including posts with only a discussion link.
  - `github-prs` lists pull requests opened in the past 24 hours and still open across the 20-repository watchlist. Each result includes the author's GitHub profile and the PR link. Public requests work without credentials. Set `GITHUB_TOKEN` locally if you need a higher API quota.
  - `github-trending` lists first recorded repositories from GitHub’s all-language Daily Trending list, with all eligible contributors listed for each repository. It checks [GitStock daily snapshots](https://gitstock.org/docs/trending) from each repository’s creation date, skips repeats and incomplete history, and filters bot, agent, and unnamed accounts. The result can be empty. Earlier appearances between archive captures may be missed.
  - `trendshift <topic-slug>` lists the repository cards in the public topic page’s current snapshot. Try `ai-infrastructure` or `llm-inference`.

The local Next.js app in [apps/founder-review](apps/founder-review) reads the same SQLite database. Start it from the repository root with `npm run dev`, then open `http://127.0.0.1:3001`. The `/people` directory shows saved people, their status, and linked Scout evidence. `/founders` opens the same directory.

Open `/signals` to browse saved evidence by source and the UTC date Radar first saw it. Run Scout there to collect and ingest a source for the current day or a selected edition, depending on the source. `/settings/scout` lists the available sources and run options.

Open `/chat` to research a founder and preview a cited review. Approve the save to store it in SQLite and read it back from the Person profile.

## Local Scout ingestion

Run these commands from the repository root:

```sh
yarn workspace @boldcap/scout arxiv | yarn workspace @boldcap/ingestion ingest
yarn workspace @boldcap/ingestion review --limit 10
```

Scout fetches JSON on demand. The explicit ingest command saves it to `.local/radar.sqlite`. Pass a JSON file to `ingest` to replay a saved batch, or use `--db path` on either command to select another database.

Ingestion matches GitHub, LinkedIn, and ORCID profile links by their normalized identifiers. It links observations to existing People and creates a Person with status `new` when a recognized identifier has no owner. Each source observation stays with its signal. Name-only observations and profiles whose identifiers point to different People appear in the read-only review queue. Use `review --signal <url>` to inspect the evidence for a particular result.

## Development setup

Use Node **26.8.1**, Corepack, and Yarn **4.18.1**. Run these commands from the repository root.

```sh
nvm use
corepack enable
yarn install --immutable
yarn check
```

For fnm, use `fnm use` in place of `nvm use`. The root lockfile covers the active packages. Local workspace dependencies use `workspace:*`. `yarn check` runs type checking and lint.

## Person enrichment

Call `enrichPeople` from `@boldcap/research` on the server and supply `PARALLEL_API_KEY` through server-side configuration. Each row can use any combination of name, LinkedIn URL, X or GitHub handle or profile URL, personal website, and company as an identity hint. Use `handle` when the platform is unknown. The function returns one result per input in the same order, with identity status, findings, conflicts, and available citations and confidence.

## Delivery direction

Go wide before deep: establish a simple connected founder → evidence → assessment → partner decision → retained feedback → revisit workflow, then deepen individual capabilities. Approve each concrete implementation scope before changes. Add infrastructure, packages, and persistent objects only when a working capability requires them.

Meeting forms remain deferred. Fund thesis criteria and provider configuration must be supplied before their respective integrations; the repository does not assume either.

- [Agent instructions](AGENTS.md)
- [Contribution guide](CONTRIBUTING.md)
- [License](LICENSE): proprietary; all rights reserved.
