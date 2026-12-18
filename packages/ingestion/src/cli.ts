import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { signalWithPeopleSchema } from "@boldcap/domain/signal";
import { researchScoutAuthor } from "@boldcap/research/exa";
import { z } from "zod";
import { linkConferenceOrcidAuthors } from "./conference-orcid-links.ts";
import { linkNeuripsAuthors } from "./neurips-author-links.ts";
import { scoutReviewQueue } from "./scout-ingestion.ts";
import { collectScoutRun, resolveRun } from "./scout-run.ts";
import { setTimeout as delay } from "node:timers/promises";
import { listScoutJobs, requeueFailedScoutJob } from "./scout-jobs.ts";
import { backfillHuggingFaceClaims, canLinkObservationWithoutResearch, processScoutJob, queueScoutBackfill, queueScoutCollection, queueScoutObservations } from "./scout-worker.ts";
import { queueDailyScout } from "./scout-schedule.ts";
import { startTagWorker } from "./person-tags.ts";
import { mergeRadarPeople } from "./person-merges.ts";
import { runScoutFollowUp } from "./scout-follow-up.ts";
import { previewScoutEnrichment, readHuggingFaceEdition } from "./scout-enrichment.ts";
import { enrichmentBatchSchema, reviewedProfileLinksSchema, saveScoutEnrichment } from "./scout-enrichment-store.ts";
import { classifyIndianOriginBatch, defaultScoutTriageModel, runScoutTriage, scoutTriageBatchSize, triageQueuedScoutJobs } from "./scout-triage.ts";

const usage = `Usage:
  yarn workspace @boldcap/ingestion scout-run <source> [option] [--db path]
  yarn workspace @boldcap/ingestion scout-enqueue <source> [option] [--db path]
  yarn workspace @boldcap/ingestion scout-worker [--once] [--db path]
  yarn workspace @boldcap/ingestion scout-triage [--limit 40] [--dry-run] [--db path]
  yarn workspace @boldcap/ingestion scout-jobs [--db path]
  yarn workspace @boldcap/ingestion scout-backfill [--limit 100] [--db path]
  yarn workspace @boldcap/ingestion scout-hf-claims <date> [--limit 3] [--db path]
  yarn workspace @boldcap/ingestion scout-retry <job-id> [--db path]
  yarn workspace @boldcap/ingestion merge-people <survivor-id> <duplicate-id> --evidence <url> [--db path]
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

function loadRepoEnv() {
  const envFile = fileURLToPath(new URL("../../../.env.local", import.meta.url));
  if (existsSync(envFile)) loadEnvFile(envFile);
}

function configuredExaKey() {
  loadRepoEnv();
  return process.env.EXA_API_KEY?.trim();
}

function configuredOpenRouterKey() {
  loadRepoEnv();
  return process.env.OPENROUTER_KEY?.trim() || process.env.OPENROUTER_API_KEY?.trim();
}

function exaKey() {
  const apiKey = configuredExaKey();
  if (!apiKey) throw new Error("Set EXA_API_KEY in the repository .env.local or the shell environment.");
  return apiKey;
}

function openRouterKey() {
  const apiKey = configuredOpenRouterKey();
  if (!apiKey) throw new Error("Set OPENROUTER_KEY or OPENROUTER_API_KEY in the repository .env.local or the shell environment.");
  return apiKey;
}

try {
  const [action, ...args] = process.argv.slice(2);
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    db: { type: "string" }, limit: { type: "string" }, signal: { type: "string" },
    edition: { type: "string" }, reviewed: { type: "string" }, seed: { type: "boolean" }, help: { type: "boolean" },
    evidence: { type: "string" },
    "dry-run": { type: "boolean" }, retry: { type: "boolean" }, once: { type: "boolean" },
  } });
  const cwd = process.env.INIT_CWD ?? process.cwd();
  const root = fileURLToPath(new URL("../../../", import.meta.url));
  const db = values.db ? resolve(cwd, values.db) : resolve(root, process.env.RADAR_DB_PATH || ".local/radar.sqlite");

  if (values.seed && action !== "link-icml-authors") throw new Error("--seed is available only with link-icml-authors.");
  if (values["dry-run"] && action !== "follow-up" && action !== "scout-triage") throw new Error("Use --dry-run with follow-up or scout-triage.");
  if (values.retry && action !== "follow-up") throw new Error("Use --retry with follow-up.");
  if (values.once && action !== "scout-worker") throw new Error("Use --once with scout-worker.");
  if (values.evidence && action !== "merge-people") throw new Error("Use --evidence with merge-people.");
  if (values.help) {
    console.log(usage);
  } else if ((action === "scout-enqueue" || action === "scout-run") && positionals.length >= 1 && positionals.length <= 2 && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    console.log(JSON.stringify(queueScoutCollection(db, positionals[0], positionals[1]), null, 2));
  } else if (action === "scout-jobs" && !positionals.length && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    console.log(JSON.stringify(listScoutJobs(db), null, 2));
  } else if (action === "scout-backfill" && !positionals.length && !values.signal && !values.edition && !values.reviewed) {
    const limit = Number(values.limit ?? 100);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1_000) throw new Error("The backfill limit must be 1–1000.");
    console.log(JSON.stringify(queueScoutBackfill(db, limit), null, 2));
  } else if (action === "scout-hf-claims" && positionals.length === 1 && !values.signal && !values.edition && !values.reviewed) {
    const edition = z.iso.date().parse(positionals[0]);
    console.log(JSON.stringify(await backfillHuggingFaceClaims(db, edition, Number(values.limit ?? 3)), null, 2));
  } else if (action === "scout-retry" && positionals.length === 1 && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    if (!requeueFailedScoutJob(db, positionals[0])) throw new Error("Scout job was not found or is not failed.");
    console.log(JSON.stringify({ id: positionals[0], status: "queued" }));
  } else if (action === "merge-people" && positionals.length === 2 && values.evidence && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    console.log(JSON.stringify(mergeRadarPeople(db, positionals[0], positionals[1], values.evidence), null, 2));
  } else if (action === "scout-triage" && !positionals.length && !values.signal && !values.edition && !values.reviewed) {
    const limit = Number(values.limit ?? scoutTriageBatchSize);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw new Error("The triage limit must be 1–200.");
    const key = openRouterKey();
    const model = process.env.RADAR_SCOUT_TRIAGE_MODEL?.trim() || defaultScoutTriageModel;
    const report = await runScoutTriage(db, {
      limit,
      dryRun: values["dry-run"],
      classify: (candidates) => classifyIndianOriginBatch(candidates, key, model),
      canLinkWithoutResearch: canLinkObservationWithoutResearch,
    });
    console.log(JSON.stringify({ db, ...report }, null, 2));
  } else if (action === "scout-worker" && !positionals.length && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    const apiKey = configuredExaKey();
    const dailyResearchLimit = Number(process.env.RADAR_SCOUT_EXA_DAILY_LIMIT ?? 100);
    if (!Number.isSafeInteger(dailyResearchLimit) || dailyResearchLimit < 0) {
      throw new Error("RADAR_SCOUT_EXA_DAILY_LIMIT must be a nonnegative integer.");
    }
    if (!apiKey) console.error("EXA_API_KEY is unset. Collection can run while new enrichment waits.");
    const triageEnabled = process.env.RADAR_SCOUT_TRIAGE !== "0";
    const triageModel = process.env.RADAR_SCOUT_TRIAGE_MODEL?.trim() || defaultScoutTriageModel;
    const scheduled = process.env.RADAR_SCOUT_SCHEDULE === "1";
    let scheduledDay = "";
    let nextBackfill = 0;
    let nextTriageAt = 0;
    let stopping = false;
    for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { stopping = true; });
    const tagKey = configuredOpenRouterKey();
    if (triageEnabled && !tagKey) {
      console.error("OPENROUTER_KEY is unset. Paid Scout enrichment waits for triage (set RADAR_SCOUT_TRIAGE=0 to bypass).");
    }
    if (!values.once && tagKey && process.env.RADAR_TAG_WORKER !== "0") startTagWorker(db, tagKey, () => stopping);
    while (!stopping) {
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      if (scheduled && scheduledDay !== day) {
        queueDailyScout(db, now);
        scheduledDay = day;
      }
      if (scheduled && apiKey && dailyResearchLimit && now.getTime() >= nextBackfill) {
        queueScoutBackfill(db, dailyResearchLimit, true);
        nextBackfill = now.getTime() + 15 * 60_000;
      }
      if (triageEnabled && tagKey && now.getTime() >= nextTriageAt) {
        try {
          const triaged = await triageQueuedScoutJobs(db, {
            classify: (candidates) => classifyIndianOriginBatch(candidates, tagKey, triageModel),
            canLinkWithoutResearch: canLinkObservationWithoutResearch,
          });
          if (triaged.examined) {
            console.log(JSON.stringify({ kind: "triage", ...triaged }));
            nextTriageAt = Date.now() + 7_500;
          }
        } catch (error) {
          const reason = error instanceof Error && /^Decider HTTP \d+$/.test(error.message) ? error.message : "Scout triage failed";
          console.error(reason + ". Retrying triage later.");
          nextTriageAt = Date.now() + (reason.endsWith("429") ? 300_000 : 60_000);
        }
      }
      const result = await processScoutJob(db, {
        collect: (source, option) => collectScoutRun(resolveRun(source, option), root),
        research: apiKey ? (input) => researchScoutAuthor(input, apiKey) : undefined,
        dailyResearchLimit,
        requireTriage: triageEnabled,
      });
      if (result) console.log(JSON.stringify(result));
      if (values.once) break;
      if (!result && !stopping) await delay(2_000);
    }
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
  } else if (action === "ingest" && positionals.length <= 1 && !values.limit && !values.signal && !values.edition && !values.reviewed) {
    if (!positionals[0] && process.stdin.isTTY) throw new Error(usage);
    const input = positionals[0] ? readFileSync(resolve(cwd, positionals[0]), "utf8") : await readPipedInput();
    const data: unknown = JSON.parse(input);
    const results = signalWithPeopleSchema.array().safeParse(data);
    if (!results.success) {
      const issue = results.error.issues[0];
      throw new Error(`Invalid Scout JSON at ${issue.path.join(".") || "input"}. ${issue.message}`);
    }
    console.log(JSON.stringify({ db, ...queueScoutObservations(db, results.data) }, null, 2));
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
