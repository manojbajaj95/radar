import { conferenceLabels, conferenceSourceSchema } from './conference-paper-candidate.ts';

function conferenceCadence(id: (typeof conferenceSourceSchema.options)[number]) {
  switch (id) {
    case "iccv": return "biennial";
    case "naacl": return "some-years";
    default: return "yearly";
  }
}

export const pausedScoutSources = ["hacker-news", "product-hunt", "cvpr", "colm"] as const;

export function scoutPaused(id: string) {
  return pausedScoutSources.some(source => source === id);
}

const catalog = [
  { id: "arxiv", name: "arXiv", description: "Latest Computer Science edition across the eight Scout categories.", input: "none", cadence: "daily" },
  { id: "hugging-face-papers", name: "Hugging Face Daily Papers", description: "Papers from a daily edition, ordered by upvotes.", input: "date", cadence: "daily" },
  ...conferenceSourceSchema.options.map((id) => ({
    id, name: conferenceLabels[id], description: "Main-track papers and their public author lists.", input: "year" as const, cadence: conferenceCadence(id),
  })),
  { id: "github-prs", name: "GitHub PRs", description: "Pull requests opened in the past 24 hours and still open in the repository watchlist.", input: "none", cadence: "daily" },
  { id: "github-trending", name: "GitHub Trending", description: "Repositories with a first recorded appearance in daily Trending snapshots.", input: "none", cadence: "daily" },
  { id: "trendshift", name: "Trendshift", description: "Repositories on a public topic page for the selected topic.", input: "topic", cadence: "on-demand" },
] as const;

export const scoutSources = catalog.filter(source => !scoutPaused(source.id));

export function scoutSourceName(id: string) {
  if (id === "product-hunt") return "Product Hunt";
  if (id === "hacker-news") return "Hacker News";
  return catalog.find((source) => source.id === id)?.name ?? id;
}
