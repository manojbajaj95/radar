import { isIP } from "node:net";

export function publicUrl(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      !url.hostname.includes(".") || isIP(url.hostname) || /\.(local|internal|localhost)$/.test(url.hostname)) return null;
    url.hash = "";
    url.search = "";
    return url.href;
  } catch {
    return null;
  }
}

const citationParameters: Record<string, string> = {
  "openreview.net": "id",
  "scholar.google.com": "user",
  "youtube.com": "v",
};

export function publicEvidenceUrl(value: string | null | undefined) {
  const safe = publicUrl(value);
  if (!safe || !value) return safe;
  const url = new URL(safe);
  const parameter = citationParameters[url.hostname.replace(/^www\./, "")];
  if (parameter) {
    const id = new URL(value).searchParams.get(parameter);
    if (id && /^[\w-]{1,100}$/.test(id)) url.searchParams.set(parameter, id);
  }
  return url.href;
}
