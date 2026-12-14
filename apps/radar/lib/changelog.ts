export interface ChangelogEntry {
  date: string;
  title: string;
  summary: string;
}

export const changelogEntries: readonly ChangelogEntry[] = [
  {
    date: "2026-12-14",
    title: "Simpler Chat and automatic Scout enrichment",
    summary: "Streamlined Radar Chat with a single tool loop, built-in people search, and explicit saves, and updated Scout to enrich profiles before saving.",
  },
  {
    date: "2026-12-10",
    title: "Feedback board, account management, and pipeline stages",
    summary: "Added the Feedback board, Settings account management, pipeline stage tracking on People, and opt-in online people search.",
  },
  {
    date: "2026-12-09",
    title: "Simpler founder briefs and page polish",
    summary: "Streamlined new founder briefs while preserving review history and refined shared controls across Radar pages.",
  },
  {
    date: "2026-12-08",
    title: "People review workflow and queued Scout runs",
    summary: "Added human review controls for People, side-by-side profile previews in Chat, deep research from saved profiles, and queued Scout ingestion.",
  },
  {
    date: "2026-12-04",
    title: "Hosted accounts, Railway deployment, and MCP OAuth",
    summary: "Added Radar account sign-in, OAuth for MCP connections, and SQLite-backed hosting on Railway.",
  },
  {
    date: "2026-12-03",
    title: "Expanded Chat research and Scout workflows",
    summary: "Extended research capabilities in Radar Chat alongside Scout discovery workflows.",
  },
  {
    date: "2026-12-01",
    title: "Saved chats and People search",
    summary: "Added persistent Radar chat history, shared chat profiles, and improved People search.",
  },
  {
    date: "2026-11-30",
    title: "Founder research in Chat",
    summary: "Integrated founder research workflows directly into Radar Chat.",
  },
  {
    date: "2026-11-28",
    title: "Broader Scout discovery and author follow-up",
    summary: "Expanded Scout signal sources and added author follow-up enrichment.",
  },
  {
    date: "2026-11-24",
    title: "Standalone Radar app with SQLite and Scout",
    summary: "Moved Radar to a standalone app backed by local SQLite with normalized Scout ingestion and additional sources.",
  },
  {
    date: "2026-11-23",
    title: "Initial app and paper discovery",
    summary: "Launched the initial review app alongside arXiv and Hugging Face discovery in Scout.",
  },
];
