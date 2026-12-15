function setting(value: string | undefined, fallback: number) {
  const parsed = Number(value ?? fallback);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

export function reviewSettings() {
  const daily = setting(process.env.RADAR_REVIEW_DAILY_LIMIT, 100);
  const concurrency = Math.min(8, setting(process.env.RADAR_REVIEW_CONCURRENCY, 1));
  const provider = process.env.RADAR_SEARCH_PROVIDER?.trim() || "exa";
  const search = provider === "parallel" ? process.env.PARALLEL_API_KEY : provider === "exa" ? process.env.EXA_API_KEY : undefined;
  const enabled = Boolean(process.env.RADAR_REVIEW_WORKER === "1" && daily && concurrency &&
    (process.env.OPENROUTER_KEY?.trim() || process.env.OPENROUTER_API_KEY?.trim()) && search?.trim());
  return { daily, concurrency, enabled };
}
