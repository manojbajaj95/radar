import { conferenceLabels, conferenceSourceSchema } from './conference-paper-candidate.ts';

function conferenceCadence(id: (typeof conferenceSourceSchema.options)[number]) {
  switch (id) {
    case "iccv": return "biennial";
    case "naacl": return "some-years";
    default: return "yearly";
  }
}

export const scoutSources = [
  { id: "arxiv", name: "arXiv", description: "Latest Computer Science edition across the eight Scout categories.", input: "none", cadence: "daily" },
  { id: "hugging-face-papers", name: "Hugging Face Daily Papers", description: "Papers from a daily edition, ordered by upvotes.", input: "date", cadence: "daily" },
  ...conferenceSourceSchema.options.map((id) => ({
    id, name: conferenceLabels[id], description: "Main-track papers and their public author lists.", input: "year" as const, cadence: conferenceCadence(id),
  })),
  { id: "hacker-news", name: "Hacker News", description: "Show HN and Launch HN stories from the past 24 hours.", input: "none", cadence: "daily" },
  { id: "github-prs", name: "GitHub PRs", description: "Pull requests opened in the past 24 hours and still open in the repository watchlist.", input: "none", cadence: "daily" },
  { id: "github-trending", name: "GitHub Trending", description: "Repositories with a first recorded appearance in daily Trending snapshots.", input: "none", cadence: "daily" },
  { id: "trendshift", name: "Trendshift", description: "Repositories on a public topic page for the selected topic.", input: "topic", cadence: "on-demand" },
] as const;

export function scoutSourceName(id: string) {
  return scoutSources.find((source) => source.id === id)?.name ?? id;
}
