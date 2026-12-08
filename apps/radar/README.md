# Radar app

From the repository root, run `npm run dev` and open `http://127.0.0.1:3001`. The app binds to loopback and starts at `/chat`. It loads the app and repository `.env.local` files. Set `RADAR_DB_PATH` to select a local database. The default is `.local/radar.sqlite`, and relative paths resolve from the repository root.

## Research and review

In `/chat`, paste an intro, share a public profile, or attach a text-based PDF deck of up to 4 MB and 40 slides. The configured model receives the chat text and extracted deck text.

Set `OPENROUTER_KEY` or `OPENROUTER_API_KEY` in the server environment. The default OpenRouter model is `google/gemini-4-neon`. Set `FOUNDER_REVIEW_MODEL` to override it. A model ID without a provider prefix, such as `gpt-6-luna`, is sent to OpenRouter as `openai/gpt-6-luna`.

Public web search uses Exa by default and reads `EXA_API_KEY`. Set `RADAR_SEARCH_PROVIDER=parallel` and `PARALLEL_API_KEY` to use Parallel for web results. Keep `EXA_API_KEY` configured to enrich new people.

The chat shows a cited profile and an AI recommendation, then checks local People for matching public identifiers. A name-only match or conflicting identifiers requires more evidence. Click **Save review** to append the review to the matched Person or create a new Person with status **New**. An approval saves a research record. Partner decisions are a separate action.

Open the Person’s profile in `/people` to see saved reviews and their citations. `/founders` opens the same directory. Repeating an approval for the same proposal returns the existing saved review. SQLite migrates existing Scout databases when a new write needs the review schema.

## Scout

Open `/signals` to browse saved evidence. Every linked name opens its People profile, and names awaiting a profile appear as plain text. Choose a source and a first-seen period, then click **Apply**. The periods use UTC and weeks start on Monday. **Run Scout** runs the selected [Scout workspace command](../../README.md#current-implementation) and ingests the results into SQLite. GitHub PRs optionally uses a server-side `GITHUB_TOKEN`. `/settings/scout` lists each source's run options, last successful run, and next scheduled run.

The Scout preview in chat supports selecting a specific person from a source before starting research.
