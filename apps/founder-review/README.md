# Radar app

From the repository root, run `npm run dev` and open `http://127.0.0.1:3001`. The app binds to loopback and starts at `/chat`. It loads the app and repository `.env.local` files. Set `RADAR_DB_PATH` to select a local database. The default is `.local/radar.sqlite`, and relative paths resolve from the repository root.

## Research and review

In `/chat`, paste an intro, share a public profile, or attach a text-based PDF deck of up to 4 MB and 40 slides. The configured OpenAI model receives the chat text and extracted deck text. Public search uses public identity hints and questions. It uses Parallel when configured and falls back to OpenAI web search when Parallel is unavailable. Set `OPENAI_API_KEY` and optionally `PARALLEL_API_KEY` in the server environment.

The chat shows a cited profile and an AI recommendation, then checks local People for matching public identifiers. A name-only match or conflicting identifiers requires more evidence. Click **Save review** to append the review to the matched Person or create a new Person with status **New**. An approval saves a research record. Partner decisions are a separate action.

Open the Person’s profile in `/people` to see saved reviews and their citations. `/founders` opens the same directory. Repeating an approval for the same proposal returns the existing saved review. SQLite migrates existing Scout databases when a new write needs the review schema.

## Scout

Open `/signals` to browse saved evidence, follow links to People, or select **Research in chat** to start a draft with the signal’s source URL. First-seen filters use inclusive UTC dates. **Run Scout** runs the selected [Scout workspace command](../../README.md#current-implementation) and ingests the results into SQLite. GitHub PRs optionally uses a server-side `GITHUB_TOKEN`. `/settings/scout` lists the sources and their run options.

The Scout preview in chat supports selecting a specific person from a source before starting research.
