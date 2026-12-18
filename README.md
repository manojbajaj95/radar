# Radar

Boldcap’s standalone investment intelligence system. The current workflow discovers people through public signals and stores both in local SQLite.

## Current implementation

- `packages/domain` defines the shared Zod schemas and TypeScript types for people and signals.
- `packages/ingestion` stores Scout signals and their people observations in SQLite and matches profiles by known identifiers.
- `packages/research` provides server-side person enrichment through Parallel.
- `packages/scout`: on-demand discovery. Run `yarn workspace @boldcap/scout <source>` from the repository root. Each JSON result has a `signal` with its canonical URL, source, and `extra` metadata, plus a `people` array of the people the source associates with it.
  - `arxiv` lists all matching papers in the latest dated Computer Science edition across the eight Scout categories.
  - `hugging-face-papers [YYYY-MM-DD]` lists the selected daily edition by upvotes. The date defaults to today.
  - `icml [YYYY]`, `neurips [YYYY]`, `iclr [YYYY]`, `colm [YYYY]`, `cvpr [YYYY]`, `iccv [YYYY]`, `acl [YYYY]`, `emnlp [YYYY]`, `naacl [YYYY]`, `mlsys [YYYY]`, and `osdi [YYYY]` list public main-track papers and their named authors. The default edition is 2026, except ICCV and NAACL default to 2025. ACL Anthology sources read the main, long, and short paper volumes identified by the Anthology's year-based IDs.
  - `github-prs` lists pull requests opened in the past 24 hours and still open across the 20-repository watchlist. Each result includes the author's GitHub profile and the PR link. Public requests work without credentials. Set `GITHUB_TOKEN` locally if you need a higher API quota.
  - `github-trending` lists first recorded repositories from GitHub’s all-language Daily Trending list, with all eligible contributors listed for each repository. It checks [GitStock daily snapshots](https://gitstock.org/docs/trending) from each repository’s creation date, skips repeats and incomplete history, and filters bot, agent, and unnamed accounts. The result can be empty. Earlier appearances between archive captures may be missed.
  - `trendshift <topic-slug>` lists the repository cards in the public topic page’s current snapshot and up to five GitHub contributor accounts per card. Try `ai-infrastructure` or `llm-inference`.

Scout includes public profile links and publication affiliations in `people` when it can tie them to the source observation. The standard commands include available ORCIDs, OpenReview IDs, verified Hugging Face accounts, conference author records, and GitHub contributor links with evidence URLs. Coverage varies by source and edition. Radar ingestion matches GitHub, LinkedIn, ORCID and publisher-verified Hugging Face identifiers. It keeps other profile links with the observation.

The local Next.js app in [apps/radar](apps/radar) reads the same SQLite database. Start it from the repository root with `npm run dev`, then open `http://127.0.0.1:3001`. The `/people` directory shows saved people, their status, and linked Scout evidence. `/founders` opens the same directory.

Open `/signals` to browse saved evidence by source and the UTC date Radar first saw it. Run Scout there to collect and ingest a source for the current day or a selected edition, depending on the source. `/settings/scout` lists the available sources and run options.

Open `/chat` to ask a question, find people, or request research. Try “Find people who work on inference at Sarvam” for public People Search, or “Do deep research on [subject]” for an answer with sources. You can paste a public profile or professional intro, or attach a text-based PDF. Ask explicitly to save a Person or founder review to Radar. The agent checks identity, reuses saved Exa findings where available, and asks a follow-up if it cannot verify the subject. Saved briefs appear on the Person profile and earlier briefs stay in review history. You can also start from **Research this person** on a saved profile.

Set `OPENROUTER_KEY` or `OPENROUTER_API_KEY` for Chat. The default model is `google/gemini-4-neon`. Set `FOUNDER_REVIEW_MODEL` to use another OpenRouter model. Public web search uses Exa and `EXA_API_KEY` by default. To use Parallel for web search, set `RADAR_SEARCH_PROVIDER=parallel` and `PARALLEL_API_KEY`. New person enrichment uses Exa and still requires `EXA_API_KEY`.

Radar's MCP tools are available at `/api/mcp` over Streamable HTTP with OAuth. Open **Settings → MCP connections** for the endpoint URL and the Claude Code setup file. In your MCP client, sign in with your Radar account and approve access. For ChatGPT, use the hosted HTTPS endpoint and choose OAuth. Existing connections that used a shared token need to reconnect.

Use `crm_search_person` to look for a matching Person and saved Exa findings. If needed, `exa_enrich_person` takes public identity clues and returns a receipt for `crm_save_person`. Saving checks the corroborated identifiers against Radar again and returns conflicts for review. `web_search` returns evidence, citation IDs, and a signed receipt. Pass those receipts with the cited brief, confirmed Person ID, and a stable review UUID to `crm_save_founder_review`. A retry with the same UUID returns the saved review.

Radar Chat uses the [agent prompt](apps/radar/radar-agent.md) and loads the [founder-review skill](apps/radar/skills/founder-review/SKILL.md) when you start a review.

## People tags

Open **People → Filters** to combine geography, education, experience, founder history, career stage, technical background, Indian origin and domain. Select any matching value within each category. All selected categories must match. Choosing a broad domain such as Inference also includes its subdomains. The directory defaults to everyone sorted by newest added, with **Sort by** options for Newest added, Meet first, Recent signal, Most signals, and Name (A–Z). The URL retains applied filters and sort order for paging, opening profiles and bulk review selection.

On a profile, **Edit tags** replaces the automatic choices for the categories you edit. **Restore automatic tags** removes that category’s override when you save. Manual choices survive new enrichment. Pending means classification has not finished. Categories without support are omitted. A past engineering or technical research role counts toward technical background, including for current business leaders. The Technical background and Indian origin dropdowns apply immediately. Decider chooses Technical or Non-technical from the supplied work context, and Indian or Other from the person’s name and supplied profile evidence (education, work history, or stated background), independent of current work location. Sparse evidence can lead to mistakes. Profiles with no evidence stay untagged. Geography describes a documented usual work base and ignores name and education.

The continuous Scout worker uses the OpenRouter key to backfill existing people and classify new or updated records using Perplexity Decider V1.3 (free). Set `RADAR_TAG_WORKER=0` to disable this part of the worker. It sends the person’s name, professional summaries, education, employment, selected cited findings and up to twelve linked work titles to OpenRouter. It excludes the notes and review fields. No extra Exa searches are made. Free endpoint throttling can delay tagging. Failed calls remain pending for retry. The single-pass Scout command does not start the tag worker.

The tag choices and domain tree live in [tags.ts](packages/domain/src/tags.ts). [decider.ts](packages/ingestion/src/decider.ts) defines the questions and thresholds. Only the assigned tags and category overrides are stored. Tags do not set pipeline stage or human review status.

## Background AI reviews

In People, select rows or check the header to select the current page. Choose **Select all matching founders** to include other pages with the same filters. Changing pages or filters clears the selection. Click **Run AI reviews** to preview eligibility, optionally reduce the count, then confirm. Radar queues founders in name order and checks the selection again before starting the batch.

Only New founders with a confirmed LinkedIn, GitHub, ORCID or Hugging Face identifier qualify. Radar skips existing reviews, human stage decisions and active jobs. A cited review can set Must Meet, Meet, Watch or Pass and leaves the human review status alone. In People, **Meet first** puts Must Meet ahead of Meet. The worker checks eligibility again before saving. Failures and clarification requests can be retried from People. Pausing stops new starts and allows running reviews to finish.

The web server processes SQLite review jobs while awake, even after you close the tab. Interrupted jobs become available again after a four-minute lease. Set `RADAR_REVIEW_CONCURRENCY` (default 1, maximum 8) and `RADAR_REVIEW_DAILY_LIMIT` (default 100 starts per UTC day, including retries). Zero disables processing. Each review can incur multiple model and search charges. These limits are separate from Scout enrichment.

## Local Scout ingestion

The app starts the Scout worker automatically. Use **Run Scout** in Signals to queue a source and see its progress. If you are running without the app, start `yarn workspace @boldcap/ingestion scout-worker`, enqueue a collection with `yarn workspace @boldcap/ingestion scout-enqueue <source> [option]`, and inspect recent jobs with `yarn workspace @boldcap/ingestion scout-jobs`. Use the same `--db` path for all three commands. The worker runs until stopped, or processes one available job with `--once`.

New research waits if `EXA_API_KEY` is unset. `RADAR_SCOUT_EXA_DAILY_LIMIT` defaults to 100 new requests per UTC day. Jobs above that limit remain queued. Before spending new Exa credits, the worker triages queued observations in batches of up to 40 using Perplexity Decider (`perplexity/pplx-decider-v1.3:free`, override with `RADAR_SCOUT_TRIAGE_MODEL` or disable with `RADAR_SCOUT_TRIAGE=0`) to keep likely Indian-origin candidates regardless of current location and skip non-Indian observations as `skipped_triage` (recorded in `scout_follow_up_decisions` under `indian-origin-name-triage-v1`). Observations that already match a cached Person link without spending Exa. Preview triage decisions without writing via `yarn workspace @boldcap/ingestion scout-triage --limit 40 --dry-run`. With scheduling enabled, the worker checks for historical observations every 15 minutes and keeps up to 20 backfill jobs pending. It prioritizes fresh feeds for four out of five requests and older work for the fifth, using available work if a queue is empty. The worker pauses when its host sleeps. Fresh signals reuse profiles already researched and can queue a refresh after 30 days. Use `yarn workspace @boldcap/ingestion scout-backfill --limit 100` to enqueue historical Scout observations and linked People without cached enrichment. Use `yarn workspace @boldcap/ingestion scout-retry <job-id>` to retry an exhausted job.

After reviewing the evidence for a duplicate, run `yarn workspace @boldcap/ingestion merge-people <survivor-id> <duplicate-id> --evidence <url>`. Radar retains both profiles' linked signals, notes, reviews, and chat threads. The old People link opens the surviving profile.

Product Hunt is disabled in Radar and the Scout CLI.

Run these commands from the repository root:

```sh
yarn workspace @boldcap/ingestion scout-run arxiv
yarn workspace @boldcap/ingestion scout-run hugging-face-papers 2026-11-25
yarn workspace @boldcap/ingestion review --limit 10
```

`scout-run`, `scout-enqueue`, and **Run Scout** all use the persistent queue in `.local/radar.sqlite`. Manual Hugging Face runs use the selected edition date, conferences use the edition year, and rolling sources use the UTC day plus the topic when applicable.

For discovery only, run the source in `@boldcap/scout` to emit JSON. To import a saved batch, pass a JSON file or pipe Scout output to `@boldcap/ingestion ingest`. It saves the observations and queues the same identity and enrichment workflow. Pass `--db path` to select another database.

Each observation goes through match, enrich, match again, and save. Radar matches known GitHub, LinkedIn, ORCID, and publisher-verified Hugging Face accounts. It reuses current enrichment when available. For fresh enrichment, Scout uses Exa deep-lite with the original activity, byline, affiliations and account links. New profiles require high-confidence cited identity evidence. Exa-proposed identifiers require a high-confidence profile field and a citation to that account. A verified Hugging Face byline can supply the identifier directly. A match links the signal to an existing Person. Scout creates a Person only after enrichment, with a name and a corroborated identifier. An account login alone does not qualify as a name. Pending and unresolved observations remain internal evidence. Signals shows only linked profiles and counts distinct people per source. Hacker News collection is disabled because the adapter supplies submitter handles without names. COLM and CVPR are paused in Radar after 3/5 and 2/5 pilot saves respectively, below the 4/5 threshold. Their standalone discovery commands remain available. Historical links are preserved. Use `review --signal <url>` to inspect pending observations and identity conflicts. Use `scout-hf-claims <date> --limit 3` to backfill verified Hugging Face account IDs for an existing edition in a bounded batch.

## Development setup

Use Node **26.8.1**, Corepack, and Yarn **4.18.1**. Run these commands from the repository root.

```sh
nvm use
corepack enable
yarn install --immutable
yarn check
```

For fnm, use `fnm use` in place of `nvm use`. The root lockfile covers the active packages. Local workspace dependencies use `workspace:*`. `yarn check` runs type checking and lint.

## Radar accounts

Set `BETTER_AUTH_SECRET` to a stable random value of at least 32 characters in server configuration. For local use, put it in `.env.local`. Radar creates `radar-auth.sqlite` alongside the Radar database and uses it to store accounts and sessions.

Create an account with `yarn workspace radar add-user <email> "<name>"`. In a terminal, the command prompts for the password without echoing it. Use a password of at least 12 characters and share it through a secure channel. Each person can sign in to the shared Radar workspace with their own account. Public registration is closed.

To set up the first Admin, run `yarn workspace radar promote-admin <email>` for an existing account. Admins can view accounts, add Users or Admins, set passwords, and delete accounts under **Settings → Accounts**. Existing accounts start as Users. Radar protects the last Admin from deletion and signs an account out of all browsers when its password changes.

The browser and app API require a session. External MCP clients authenticate with OAuth access tokens issued for Radar MCP.

## Railway deployment

Production runs on Railway in the `radar` project, on the `radar-web` service in the `production` environment. Open [Radar](https://radar.mbajaj.me) to sign in.

Deploy from the repository root using the [Dockerfile](Dockerfile). Attach a persistent volume at `/data` to keep `/data/radar.sqlite` and `/data/radar-auth.sqlite` across deployments. The server listens on Railway's `PORT`.

Attach `radar.mbajaj.me` to the Railway service. In the Cloudflare DNS zone for `mbajaj.me`, use the CNAME target Railway provides for `radar` with proxying disabled. Add the TXT ownership record Railway provides at `_railway-verify.radar`. Once Railway reports verified ownership and a valid certificate, confirm that the hostname serves the sign-in page over HTTPS.

Set `FOUNDER_REVIEW_URL=https://radar.mbajaj.me` on the production service. Radar uses this origin for sign-in redirects and MCP OAuth metadata.

Set `BETTER_AUTH_SECRET` on the service before deploying. Run account CLI commands from a shell on the running service so they write to `/data/radar-auth.sqlite`.

Production startup runs the worker beside the web app on the same SQLite volume. It queues arXiv, GitHub PRs, and GitHub Trending once per UTC day and checks the last three completed Hugging Face editions. Rolling sources resume from their current publication window after downtime. Conferences and topic-specific runs can be queued on demand. Use `RADAR_SCOUT_SCHEDULE=0` to pause automatic collection and backfill or `RADAR_SCOUT_SCHEDULE=1` to enable it in local development.

## Person enrichment

Run the end-to-end follow-up workflow for a saved signal:

```sh
yarn workspace @boldcap/ingestion follow-up --signal <signal-url> --dry-run
yarn workspace @boldcap/ingestion follow-up --signal <signal-url> --limit 3
yarn workspace @boldcap/ingestion follow-up --signal <signal-url> --reviewed profiles.json
```

The initial policy records `worth_follow_up = true` for every observation. The decision gates Exa research and leaves Scout ingestion and Person creation independent. The report counts excluded observations and distinct linked People by reason. `--dry-run` reports the saved decisions and jobs without writing or calling Exa.

The workflow saves one Exa job per verified Person and holds unresolved identity research against its observation. To approve a cited identity match, use the same reviewed profile file format as `enrich-apply`. Follow-up reuses the approved research once the observation is linked. Person jobs save cited findings and can fill a blank summary when Exa corroborates the identity and summary. `--limit` caps new Exa calls per invocation. Use `--retry` to rerun a failed job or reclaim a job that has been running for at least five minutes.

Link saved ICLR or ICML 2026 authors to existing People by ORCID:

```sh
mkdir -p .local
yarn workspace @boldcap/scout iclr-author-identities > .local/iclr-author-identities.json
yarn workspace @boldcap/ingestion link-iclr-authors .local/iclr-author-identities.json
yarn workspace @boldcap/scout icml-author-identities > .local/icml-author-identities.json
yarn workspace @boldcap/ingestion link-icml-authors .local/icml-author-identities.json
```

Scout checks public OpenReview authorship metadata against the official conference roster and reads the OpenReview-to-ORCID associations from pinned ACL Anthology paper metadata. Ingestion uses the ORCID to link existing People, saves the evidence, and preserves existing profiles. Authors without matching evidence or a saved ORCID owner stay unresolved.

Pass `--seed` to `link-icml-authors` to create one Person per corroborated ORCID without an owner. An existing observation link or a same-name profile without an ORCID leaves the candidate for review.

Link additional NeurIPS papers to People whose profile was already reviewed on a NeurIPS paper from the same edition:

```sh
yarn workspace @boldcap/scout neurips-author-identities 2026 > .local/neurips-author-identities.json
yarn workspace @boldcap/ingestion link-neurips-authors .local/neurips-author-identities.json
```

The NeurIPS catalog author ID applies within that edition. The link records the original reviewed observation and the catalog as evidence.

Preview Exa research for unresolved observations on a saved Scout signal:

```sh
yarn workspace @boldcap/ingestion enrich-preview --signal https://huggingface.co/papers/2611.25403 --limit 3
```

Set `EXA_API_KEY` in the root `.env.local`. The preview sends public source context to Exa and returns cited findings, one-line summaries where available, and Exa's proposed identity status. Review the cited identity evidence before relying on a suggested profile match. The preview reads SQLite without writing to it.

To research every unresolved author observation in a saved Hugging Face edition and save the cited findings:

```sh
yarn workspace @boldcap/ingestion enrich-preview --edition 2026-11-25 > .local/author-research.jsonl
yarn workspace @boldcap/ingestion enrich-apply "$PWD/.local/author-research.jsonl"
```

To also link reviewed profiles, pass `--reviewed` with a JSON array of entries containing `signalUrl`, `observationKey`, `profileUrl`, and `evidenceUrls`. Each entry selects one corroborated GitHub, LinkedIn, or ORCID profile from the preview. You can save a batch first and reapply it with reviewed profiles later. Radar uses the original saved findings for approval and retains the original Scout observation. Reapplying the same selections reuses the saved results.

Call `enrichPeople` from `@boldcap/research` on the server and supply `PARALLEL_API_KEY` through server-side configuration. Each row can use any combination of name, LinkedIn URL, X or GitHub handle or profile URL, personal website, and company as an identity hint. Use `handle` when the platform is unknown. The function returns one result per input in the same order, with identity status, findings, conflicts, and available citations and confidence.

## Delivery direction

Go wide before deep: establish a simple connected founder → evidence → assessment → partner decision → retained feedback → revisit workflow, then deepen individual capabilities. Approve each concrete implementation scope before changes. Add infrastructure, packages, and persistent objects only when a working capability requires them.

Meeting forms remain deferred. Fund thesis criteria and provider configuration must be supplied before their respective integrations; the repository does not assume either.

- [Agent instructions](AGENTS.md)
- [Contribution guide](CONTRIBUTING.md)
- [License](LICENSE): proprietary; all rights reserved.
