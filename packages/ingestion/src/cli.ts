import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { signalWithPeopleSchema } from "@boldcap/domain/signal";
import { researchScoutAuthor } from "@boldcap/research/exa";
import { z } from "zod";
import { runD1Scout } from "./d1-scout.ts";
import { linkConferenceOrcidAuthors } from "./conference-orcid-links.ts";
import { linkNeuripsAuthors } from "./neurips-author-links.ts";
import { ingestScoutResults, scoutReviewQueue } from "./scout-ingestion.ts";
import { runAndIngestScout } from "./scout-run.ts";
import { runScoutFollowUp } from "./scout-follow-up.ts";
import { previewScoutEnrichment, readHuggingFaceEdition } from "./scout-enrichment.ts";
import { enrichmentBatchSchema, reviewedProfileLinksSchema, saveScoutEnrichment } from "./scout-enrichment-store.ts";

const usage = `Usage:
  yarn workspace @boldcap/ingestion scout-run <source> [option] [--db path | --d1 [--remote | --persist-to path]]
  yarn workspace @boldcap/ingestion follow-up --signal url [--limit 3] [--dry-run] [--reviewed profiles.json] [--retry] [--db path]
  yarn workspace @boldcap/ingestion link-iclr-authors <evidence.json> [--db path]
  yarn workspace @boldcap/ingestion link-icml-authors <evidence.json> [--seed] [--db path]
  yarn workspace @boldcap/ingestion link-neurips-authors <evidence.json> [--db path]
  yarn workspace @boldcap/ingestion ingest [scout.json] [--db path]
  yarn workspace @boldcap/ingestion review [--db path] [--limit 25] [--signal url]
  yarn workspace @boldcap/ingestion enrich-preview --signal url [--db path] [--limit 3]
  yarn workspace @boldcap/ingestion enrich-preview --edition YYYY-MM-DD [--db path]
  yarn workspace @boldcap/ingestion enrich-apply results.jsonl [--reviewed profiles.json] [--db path]

Ingest reads a Scout JSON array from a file or standard input.
The default database is .local/radar.sqlite in the repository root.`;

async function readPipedInput() {
  process.stdin.setEncoding("utf8");
  const chunks: string[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return chunks.join("");
}

function exaKey() {
  const envFile = fileURLToPath(new URL("../../../.env.local", import.meta.url));
  if (existsSync(envFile)) loadEnvFile(envFile);
  const apiKey = process.env.EXA_API_KEY?.trim();
  if (!apiKey) throw new Error("Set EXA_API_KEY in the repository .env.local or the shell environment.");
  return apiKey;
}

try {
  const [action, ...args] = process.argv.slice(2);
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    db: { type: "string" }, limit: { type: "string" }, signal: { type: "string" },
    edition: { type: "string" }, reviewed: { type: "string" }, seed: { type: "boolean" }, help: { type: "boolean" },
    "dry-run": { type: "boolean" }, retry: { type: "boolean" },
    d1: { type: "boolean" }, remote: { type: "boolean" }, "persist-to": { type: "string" },
  } });
  const cwd = process.env.INIT_CWD ?? process.cwd();
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const db = values.db ? resolve(cwd, values.db) : resolve(root, ".local/radar.sqlite");

  if ((values.d1 || values.remote || values["persist-to"]) &&
      (action !== "scout-run" || !values.d1 || values.db || (values.remote && values["persist-to"]))) {
    throw new Error("Use --d1 with scout-run. --remote and --persist-to select different D1 targets.");
  }
  if (values.seed && action !== "link-icml-authors") throw new Error("--seed is available only with link-icml-authors.");
  if ((values["dry-run"] || values.retry) && action !== "follow-up") throw new Error("Use --dry-run and --retry with follow-up.");
  if (values.help) {
    console.log(usage);
  } else if (action === "follow-up" && values.signal && !positionals.length && !values.edition) {
    const limit = Number(values.limit ?? 3);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 25) throw new Error("The follow-up limit must be 1–25.");
    const dryRun = values["dry-run"];
    if (dryRun && (values.reviewed || values.retry)) throw new Error("Run follow-up without --dry-run to apply reviewed profiles or retry failures.");
    const reviewed = values.reviewed
      ? reviewedProfileLinksSchema.parse(JSON.parse(readFileSync(resolve(cwd, values.reviewed), "utf8"))) : undefined;
    const apiKey = dryRun ? undefined : exaKey();
    const report = await runScoutFollowUp(db, values.signal, {
      limit, reviewed, retry: values.retry, research: apiKey ? (input) => researchScoutAuthor(input, apiKey) : undefined,
    });
    console.log(JSON.stringify({ db, ...report }, null, 2));
    if (report.items.some(({ status }) => status === "failed")) process.exitCode = 1;
  } else if ((action === "link-iclr-authors" || action === "link-icml-authors" || action === "link-neurips-authors") &&
      positionals.length === 1 && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    const input = JSON.parse(readFileSync(resolve(cwd, positionals[0]), "utf8"));
    const report = action === "link-neurips-authors"
      ? linkNeuripsAuthors(db, input)
      : linkConferenceOrcidAuthors(db, action === "link-iclr-authors" ? "iclr" : "icml", input, values.seed);
    console.log(JSON.stringify({ db, ...report }, null, 2));
  } else if (action === "scout-run" && positionals.length >= 1 && positionals.length <= 2 && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    const [source, option] = positionals;
    const d1 = values.d1 ? { remote: values.remote ?? false, persistTo: values["persist-to"] && resolve(cwd, values["persist-to"]) } : undefined;
    const outcome = d1 ? await runD1Scout(root, source, option, d1) : await runAndIngestScout(db, root, source, option);
    console.log(JSON.stringify({ db: d1 ? (d1.remote ? "D1 remote" : "D1 local") : db, ...outcome }, null, 2));
  } else if (action === "ingest" && positionals.length <= 1 && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    if (!positionals[0] && process.stdin.isTTY) throw new Error(usage);
    const input = positionals[0] ? readFileSync(resolve(cwd, positionals[0]), "utf8") : await readPipedInput();
    const data: unknown = JSON.parse(input);
    const results = signalWithPeopleSchema.array().safeParse(data);
    if (!results.success) {
      const issue = results.error.issues[0];
      throw new Error(`Invalid Scout JSON at ${issue.path.join(".") || "input"}. ${issue.message}`);
    }
    console.log(JSON.stringify({ db, ...ingestScoutResults(db, results.data) }, null, 2));
  } else if (action === "review" && !positionals.length && !values.edition && !values.reviewed) {
    const limit = Number(values.limit ?? 25);
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Review limit must be a positive integer.");
    console.log(JSON.stringify({ db, items: scoutReviewQueue(db, limit, values.signal) }, null, 2));
  } else if (action === "enrich-preview" && !positionals.length && !values.reviewed && Boolean(values.signal) !== Boolean(values.edition)) {
    const limit = Number(values.limit ?? 3);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 25) throw new Error("Preview limit must be 1–25.");
    const apiKey = exaKey();
    if (values.signal) {
      const preview = await previewScoutEnrichment(db, values.signal, limit, apiKey);
      console.log(JSON.stringify({ db, ...preview }, null, 2));
      if (preview.items.some((item) => item.status === "error")) process.exitCode = 1;
    } else {
      const edition = z.iso.date().safeParse(values.edition);
      if (!edition.success || values.limit) throw new Error("Use --edition YYYY-MM-DD without --limit.");
      const signals = readHuggingFaceEdition(db, edition.data);
      for (let offset = 0; offset < signals.length; offset += 3) {
        const results = await Promise.all(signals.slice(offset, offset + 3).map(({ url, authors }) =>
          previewScoutEnrichment(db, url, authors, apiKey)));
        for (const result of results) {
          console.log(JSON.stringify(result));
          if (result.items.some((item) => item.status === "error")) process.exitCode = 1;
        }
      }
    }
  } else if (action === "enrich-apply" && positionals.length === 1 && !values.signal && !values.limit && !values.edition) {
    const input = readFileSync(resolve(cwd, positionals[0]), "utf8").trim();
    if (!input) throw new Error("The enrichment file is empty.");
    let parsed: unknown[];
    try {
      parsed = [JSON.parse(input)];
    } catch {
      parsed = input.split(/\r?\n/).filter((line) => line.trim()).map((line) => JSON.parse(line));
    }
    const batches = parsed.map((batch) => enrichmentBatchSchema.parse(batch));
    const reviewed = values.reviewed
      ? reviewedProfileLinksSchema.parse(JSON.parse(readFileSync(resolve(cwd, values.reviewed), "utf8")))
      : [];
    if (!existsSync(db)) throw new Error("The Radar database does not exist. Run ingest first.");
    console.log(JSON.stringify({ db, ...saveScoutEnrichment(db, batches, reviewed) }, null, 2));
  } else {
    throw new Error(usage);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : "Scout ingestion failed.");
  process.exitCode = 1;
}
