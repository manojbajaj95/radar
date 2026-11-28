import { conferenceLabels, conferenceSourceSchema } from './conference-paper-candidate.ts';

export const scoutSources = [
  { id: "arxiv", name: "arXiv", description: "Latest Computer Science edition across the eight Scout categories.", input: "none" },
  { id: "hugging-face-papers", name: "Hugging Face Daily Papers", description: "Papers from a daily edition, ordered by upvotes.", input: "date" },
  ...conferenceSourceSchema.options.map((id) => ({
    id, name: conferenceLabels[id], description: "Main-track papers and their public author lists.", input: "year" as const,
  })),
  { id: "hacker-news", name: "Hacker News", description: "Show HN and Launch HN stories from the past 24 hours.", input: "none" },
  { id: "github-prs", name: "GitHub PRs", description: "Pull requests opened in the past 24 hours and still open in the repository watchlist.", input: "none" },
  { id: "github-trending", name: "GitHub Trending", description: "Repositories with a first recorded appearance in daily Trending snapshots.", input: "none" },
  { id: "trendshift", name: "Trendshift", description: "Repositories on a public topic page for the selected topic.", input: "topic" },
] as const;

export function scoutSourceName(id: string) {
  return scoutSources.find((source) => source.id === id)?.name ?? id;
}
