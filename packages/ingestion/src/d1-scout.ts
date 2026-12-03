import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { personRecordSchema } from "@boldcap/domain/person";
import type { SignalWithPeople } from "@boldcap/domain/signal";
import { profileIdentifiers } from "./person-identifiers.ts";
import { observationColumns, observationUpsert, scoutObservations, scoutSignalValues, signalColumns, signalUpsert } from "./scout-records.ts";
import { collectScoutRun, resolveRun } from "./scout-run.ts";

const exec = promisify(execFile);
const maxStatementBytes = 100_000;

function literal(value: string | null) {
  if (value === null) return "NULL";
  if (value.includes("\0")) return `CAST(X'${Buffer.from(value).toString("hex")}' AS TEXT)`;
  return `'${value.replaceAll("'", "''")}'`;
}

export function buildD1ScoutImport(run: { source: string; runKey: string }, results: SignalWithPeople[]) {
  const statements: string[] = [];
  const append = (statement: string) => {
    if (Buffer.byteLength(statement) > maxStatementBytes) {
      throw new Error("A Scout record exceeds the D1 statement size limit.");
    }
    statements.push(statement);
  };

  // A concurrent importer must win this unique key before it can change any evidence.
  append(`INSERT INTO scout_runs (source, run_key, completed_at)
    VALUES (${[run.source, run.runKey, new Date().toISOString()].map(literal).join(", ")});`);

  let observations = 0;
  for (const { signal, people } of results) {
    const seenAt = literal(new Date(signal.observedAt).toISOString());
    const url = literal(signal.url);
    append(`INSERT INTO signals (${signalColumns}) VALUES (${scoutSignalValues(signal).map(literal).join(", ")})
      ${signalUpsert};`);
    for (const { person, profileJson, key } of scoutObservations(people)) {
      const observationKey = literal(key);
      const linkedPerson = `(SELECT person_id FROM signal_people WHERE signal_url = ${url} AND observation_key = ${observationKey})`;
      const identifiers = profileIdentifiers(person, signal.url);
      const matchQuery = `WITH identifiers AS (
        SELECT json_extract(value, '$.kind') AS kind, json_extract(value, '$.value') AS value,
               json_extract(value, '$.evidenceUrl') AS evidence_url
        FROM json_each(${literal(JSON.stringify(identifiers))})
      ), owners AS (
        SELECT count(DISTINCT registered.person_id) AS total, min(registered.person_id) AS person_id
        FROM identifiers JOIN person_identifiers AS registered USING (kind, value)
      )`;

      if (identifiers.length) {
        const { id, name, status, summary, notes, ...details } = personRecordSchema.parse({ ...person, id: randomUUID() });
        const fields = [id, name, status, summary ?? null, notes ?? null, JSON.stringify(details)].map(literal).join(", ");
        append(`${matchQuery}
          INSERT INTO people (id, name, status, summary, notes, profile_json, created_at, updated_at)
          SELECT ${fields}, ${seenAt}, ${seenAt} FROM owners
          WHERE total = 0 AND ${linkedPerson} IS NULL;`);
        append(`${matchQuery}
          INSERT INTO person_identifiers (kind, value, person_id, evidence_url)
          SELECT identifiers.kind, identifiers.value, coalesce(owners.person_id, ${literal(id)}), identifiers.evidence_url
          FROM identifiers CROSS JOIN owners
          WHERE owners.total <= 1 AND ${linkedPerson} IS NULL
          ON CONFLICT (kind, value) DO NOTHING;`);
      }
      append(`${matchQuery}
        INSERT INTO signal_people (${observationColumns})
        SELECT ${url}, ${observationKey}, ${literal(profileJson)},
          coalesce(${linkedPerson}, CASE WHEN total = 1 THEN person_id END),
          CASE WHEN ${linkedPerson} IS NOT NULL OR total = 1 THEN 'linked'
               WHEN total > 1 THEN 'conflict' ELSE 'unresolved' END,
          ${seenAt}, ${seenAt}
        FROM owners WHERE true ${observationUpsert};`);
      observations++;
    }
  }
  return { sql: statements.join("\n"), signals: results.length, observations };
}

export async function runD1Scout(root: string, sourceId: string, option: string | undefined, settings: {
  remote: boolean;
  persistTo?: string;
}) {
  const run = resolveRun(sourceId, option);
  const identity = { source: run.source.id, runKey: run.key };
  const flags = [
    "workspace", "founder-review", "wrangler", "d1", "execute", "RADAR",
    "--config", "wrangler.app.jsonc", settings.remote ? "--remote" : "--local", "--json",
    ...(settings.persistTo ? ["--persist-to", settings.persistTo] : []),
  ];
  const execute = async (args: string[]) => {
    try {
      const { stdout } = await exec("yarn", [...flags, ...args], { cwd: root, maxBuffer: 2 * 1024 * 1024 });
      return stdout;
    } catch {
      throw new Error("D1 Scout query failed. Check the RADAR binding, applied migrations, and Wrangler access.");
    }
  };

  const completed = async () => {
    const output = await execute(["--command", `SELECT completed_at FROM scout_runs
      WHERE source = ${literal(identity.source)} AND run_key = ${literal(identity.runKey)};`]);
    const [query] = JSON.parse(output) as { results: { completed_at: string | null }[] }[];
    return Boolean(query.results[0]?.completed_at);
  };
  const alreadyIngested = () => ({
    ...identity, status: "already-ingested", message: `Already ingested ${run.source.name} for ${run.key}.`,
  });
  if (await completed()) return alreadyIngested();

  const results = await collectScoutRun(run, root);
  if (!results.length && (run.source.input === "date" || run.source.input === "year")) {
    return { ...identity, status: "empty", message: `${run.source.name} returned no signals for ${run.key}.` };
  }

  const report = buildD1ScoutImport(identity, results);
  const directory = await mkdtemp(join(tmpdir(), "radar-d1-scout-"));
  try {
    const file = join(directory, "scout.sql");
    await writeFile(file, report.sql, { mode: 0o600 });
    try {
      await execute(["--file", file, "--yes"]);
    } catch (error) {
      if (await completed().catch(() => false)) return alreadyIngested();
      throw error;
    }
    return { ...identity, status: "ingested", signals: report.signals, observations: report.observations };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
