# Founder Review

A local Next.js chat for reviewing one founder at a time. Paste an intro, share a public profile, or attach a text-based PDF deck of up to 4 MB and 40 slides. The AI SDK streams replies and shows the cited profile, Twenty lookup, and proposal. Web searches run in the background. The agent refines its queries until it has enough evidence or reaches the turn limit. You can ask follow-up questions in the same chat.

Open **Scout** and choose a source. **Hacker News** surfaces Launch HN posts from the past week and Show HN posts from the past 24 hours. **Trendshift** reads the public topic page for `llm-inference`, `ai-infrastructure`, or a topic slug you enter. **GitHub Trending** looks for first recorded daily appearances. Select **Review profile** to find the people and company behind a project. The review carries the discovery links and shows cited highlights and career peaks when evidence supports them. **New chat** returns to the shortlist.

**Signals** shows each source item with the people it lists. **People** shows each person alongside the signal where Scout found them. The same person can appear more than once. Scout discovery is on demand and leaves identity matching to ingestion.

**arXiv** lists up to 20 new papers from the latest dated Computer Science edition. Choose among Machine Learning (`cs.LG`), Artificial Intelligence (`cs.AI`), Computation and Language (`cs.CL`), Computer Vision (`cs.CV`), Robotics (`cs.RO`), Distributed Computing (`cs.DC`), Cryptography and Security (`cs.CR`), and Software Engineering (`cs.SE`). A paper that matches several selected categories appears once. On days without a fresh announcement, the previous edition remains visible with its date. Choose an author and select **Review author** to start a review with the arXiv paper as evidence of authorship.

**Hugging Face Daily Papers** lists papers in today’s edition by upvote count. Set **Edition date** to browse another day. The featured date is the date Hugging Face included the paper in Daily Papers. Choose **Review author** to include the Hugging Face paper link in Founder Review.

**ICML** and **NeurIPS** use the conferences’ public accepted main-track catalogs, with 2026 as the default edition. Search the selected year by paper title or author. **Review author** starts a profile review with the paper’s OpenReview link when available, or its conference program link. For terminal discovery, use the [Scout workspace commands](../../README.md#current-implementation).

## Scout import from the terminal

From the repository root, run `yarn workspace founder-review scout-import --preview`. This interleaves arXiv and Hugging Face papers and researches the first-listed authors of up to five papers using the existing Parallel enrichment function. It waits for the research, then previews the summary, sources, suggested Person fields, and verified Company when available. It flags possible CRM matches and identities that need more evidence. Configure `PARALLEL_API_KEY` server-side and sign in to the Twenty CLI remote first.

Omit `--preview` in an interactive terminal to get one confirmation prompt. Type **ADD** to save the ready profiles and their cited Notes. New People enter **New**. A reviewer then uses Twenty’s **Record decision** action to choose Meet, Watch, or Pass. A confirmed Company can be linked or created with the profile. The Note retains cited findings and profile fields the connection cannot write directly. Repeat runs skip already-linked papers and leave existing Person statuses intact.

Use `--source arxiv` or `--source hugging-face-papers` to run one source, `--date YYYY-MM-DD` to choose a Hugging Face edition, and `--limit` to set the batch size between 1 and 20. The arXiv import searches all eight categories and prints the latest edition date before enrichment. Enrichment handles up to three people at a time, so larger batches can take several minutes.

## Run locally

From the repository root, run `yarn workspace founder-review dev` and open `http://127.0.0.1:3001`. The service binds to loopback. It reads app and repository `.env.local` files and uses `OPENAI_API_KEY` and `PARALLEL_API_KEY` from the server environment. The configured OpenAI model receives chat text and extracted deck text. Search uses public identity hints and falls back to OpenAI web search when Parallel is unavailable.

The app uses the Twenty CLI's signed-in `boldcap` remote for CRM access. Check your session with `yarn twenty auth status --remote boldcap`. The approver is attributed to that workspace account. Use `FOUNDER_REVIEW_TWENTY_REMOTE` to select another CLI remote.

## CRM approval

The agent searches and reads Twenty. Review the cited founder profile and draft changes, then click **Add to CRM**. This creates or fills the approved Person and Company records and links an assessment Note with the AI summary, highlights, lows, recommendation, and personal notes. The live workspace API exposes standard CRM fields. Other sourced profile details go into the Note.

If an approved save is interrupted, retry it in the same chat. Stable record IDs let the app resume a partial write without creating a second Note for that approval.

## Founder CRM API

These routes use the local Founder Review address and the same Twenty CLI remote as chat.

| Method and path | Result |
| --- | --- |
| `POST /api/crm/founders` | Apply the signed approval. Send `{ "token": "…" }` from the same origin. Returns the record IDs, CRM links, and approved profile. |
| `GET /api/crm/founders/:id` | Read a Person by Twenty ID, with linked company details and up to 20 recent linked Notes. |
| `GET /api/crm/founders` | List People. Accepts `limit` (1–50, default 20) and an optional `cursor`. |
| `GET /api/crm/founders/search?q=…` | Search by full or partial name or a LinkedIn profile URL. Accepts the same pagination parameters. |

List and search return `{ items, nextCursor }`. Pass the returned cursor back with the same query to continue. Records have `personalDetails` and `companyDetails`. The detail route includes linked CRM notes in `personalDetails.notes`. The read routes return stored CRM data. The AI assessment is available on the create response and in the linked Note.
