import { rename, writeFile } from 'node:fs/promises';

export const output = '.local/startup-experiment';
export const multiFeed = 'https://raw.githubusercontent.com/yigitmeteozcan/startups/main/data/all.json';

export function isSuccessfulCompanyListing(listing: { unicorn?: boolean; status?: string }) {
  const status = listing.status?.trim().toLowerCase();
  return listing.unicorn === true || status === 'acquired' || status === 'public';
}

export function portfolioListingId(source: string, id: string) {
  return source === 'yc' ? `yc:${id.replace(/^yc-/, '')}` : `multi:${id}`;
}

export function unique(values: Array<string | undefined>) {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

export function* csvRows(text: string) {
  const cell = /("(?:[^"]|"")*"|[^",\r\n]*)(,|\r\n|\n|\r|$)/gy;
  let row: string[] = [];
  const csv = text.replace(/^\uFEFF/, '');
  while (cell.lastIndex < csv.length || row.length) {
    const token = cell.exec(csv);
    if (!token || (!token[0] && cell.lastIndex < csv.length)) throw new Error('Malformed founders.csv');
    const [, value, separator] = token;
    row.push(value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value);
    if (separator !== ',') {
      yield row;
      row = [];
    }
  }
}

function csvCell(value: string) {
  const safe = /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function toCsv(rows: string[][]) {
  return rows.map(row => row.map(csvCell).join(',')).join('\n') + '\n';
}

export async function replaceFile(path: string, value: string) {
  const temporary = `${path}.tmp`;
  await writeFile(temporary, value);
  await rename(temporary, path);
}
