import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { signalWithPeopleSchema } from "@boldcap/domain/signal";
import { ingestScoutResults, scoutReviewQueue } from "./scout-ingestion.ts";

const usage = `Usage:
  yarn workspace @boldcap/ingestion ingest [scout.json] [--db path]
  yarn workspace @boldcap/ingestion review [--db path] [--limit 25] [--signal url]

Ingest reads a Scout JSON array from a file or standard input.
The default database is .local/radar.sqlite in the repository root.`;

async function readPipedInput() {
  process.stdin.setEncoding("utf8");
  const chunks: string[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return chunks.join("");
}

try {
  const [action, ...args] = process.argv.slice(2);
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    db: { type: "string" }, limit: { type: "string" }, signal: { type: "string" }, help: { type: "boolean" },
  } });
  const cwd = process.env.INIT_CWD ?? process.cwd();
  const db = values.db ? resolve(cwd, values.db) : fileURLToPath(new URL("../../../.local/radar.sqlite", import.meta.url));

  if (values.help) {
    console.log(usage);
  } else if (action === "ingest" && positionals.length <= 1 && !values.limit && !values.signal) {
    if (!positionals[0] && process.stdin.isTTY) throw new Error(usage);
    const input = positionals[0] ? readFileSync(resolve(cwd, positionals[0]), "utf8") : await readPipedInput();
    const data: unknown = JSON.parse(input);
    const results = signalWithPeopleSchema.array().safeParse(data);
    if (!results.success) {
      const issue = results.error.issues[0];
      throw new Error(`Invalid Scout JSON at ${issue.path.join(".") || "input"}. ${issue.message}`);
    }
    console.log(JSON.stringify({ db, ...ingestScoutResults(db, results.data) }, null, 2));
  } else if (action === "review" && !positionals.length) {
    const limit = Number(values.limit ?? 25);
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Review limit must be a positive integer.");
    console.log(JSON.stringify({ db, items: scoutReviewQueue(db, limit, values.signal) }, null, 2));
  } else {
    throw new Error(usage);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Scout ingestion failed.");
  process.exitCode = 1;
}
