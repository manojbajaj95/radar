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
