import type { Source } from "@/lib/review";

export function sourceUrls(sources: Source[], ids: string[]) {
  const urls = new Map(sources.map(({ id, url }) => [id, url]));
  return ids.flatMap((id) => urls.get(id) ?? []);
}

export function profileCitationNumbers(urls: string[]) {
  const unique = [...new Set(urls.filter((url) => /^https?:\/\//i.test(url)))];
  return new Map(unique.map((url, index) => [url, index + 1]));
}

export function ProfileCitations({ urls, numbers }: { urls: string[]; numbers: ReadonlyMap<string, number> }) {
  return [...new Set(urls)].flatMap((url) => {
    const number = numbers.get(url);
    if (!number) return [];
    return [
      <a
        key={url}
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={`Source ${number} (opens in a new tab)`}
        className="ml-1 whitespace-nowrap rounded-sm text-xs font-medium text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary focus-visible:outline-2 focus-visible:outline-ring"
      >
        [{number}]
      </a>,
    ];
  });
}
