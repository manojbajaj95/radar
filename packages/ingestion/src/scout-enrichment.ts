import { personSchema } from "@boldcap/domain/person";
import { researchScoutAuthor } from "@boldcap/research/exa";
import type { DatabaseSync } from "node:sqlite";
import { readRadarDatabase } from "./database.ts";

export function readHuggingFaceEdition(path: string, date: string) {
  return readRadarDatabase(path, (db) => db.prepare(`
    SELECT s.url, COUNT(*) AS authors
    FROM signals s JOIN signal_people p ON p.signal_url = s.url
    WHERE s.source = 'hugging-face-papers' AND s.occurred_at = ? AND p.resolution_status = 'unresolved'
    GROUP BY s.url ORDER BY authors DESC, s.url
  `).all(date).map((row) => ({ url: String(row.url), authors: Number(row.authors) }))) ?? [];
}

export const initialFollowUpReason = "Initial policy includes all observations";

export function readScoutSignal(db: DatabaseSync, url: string, version: number) {
  const signal = db.prepare("SELECT source, title, occurred_at, extra_json FROM signals WHERE url = ?").get(url);
  if (!signal) throw new Error("The selected Scout signal is not in this Radar database.");
  const extra: { paperId?: string } = JSON.parse(String(signal.extra_json));
  const decision = version >= 5 ? db.prepare(`
    SELECT worth_follow_up, reason FROM scout_follow_up_decisions
    WHERE signal_url = ? AND observation_key = ?
    ORDER BY decided_at DESC, policy_version DESC LIMIT 1
  `) : undefined;
  const people = db.prepare(`
    SELECT observation_key, observed_profile_json, person_id, resolution_status
    FROM signal_people
    WHERE signal_url = ?
    ORDER BY rowid
  `).all(url).map((row) => {
    const observationKey = String(row.observation_key);
    const found = decision?.get(url, observationKey);
    return {
      observationKey,
      name: personSchema.parse(JSON.parse(String(row.observed_profile_json))).name,
      personId: typeof row.person_id === "string" ? row.person_id : null,
      status: String(row.resolution_status),
      worthFollowUp: found?.worth_follow_up !== 0,
      reason: String(found?.reason ?? initialFollowUpReason),
    };
  });
  return {
    source: String(signal.source),
    title: String(signal.title),
    url,
    paperId: typeof extra.paperId === "string" ? extra.paperId : undefined,
    occurredAt: typeof signal.occurred_at === "string" ? signal.occurred_at : undefined,
    people,
  };
}

export async function previewScoutEnrichment(path: string, url: string, limit: number, apiKey: string) {
  const snapshot = readRadarDatabase(path, (db, version) => readScoutSignal(db, url, version));
  if (!snapshot) throw new Error("The Radar database does not exist. Run ingest first.");

  const { people, ...signal } = snapshot;
  const unresolved = people.filter((person) => person.status === "unresolved");
  const selected = unresolved.filter(({ worthFollowUp }) => worthFollowUp).slice(0, limit);
  const items = [];
  for (let offset = 0; offset < selected.length; offset += 3) {
    const batch = selected.slice(offset, offset + 3);
    items.push(...await Promise.all(batch.map(async ({ name, observationKey }) => {
      const otherObservedPeople = [...new Set(people.map((person) => person.name))].filter((author) => author !== name).slice(0, 6);
      try {
        const result = await researchScoutAuthor({ ...signal, name, otherObservedPeople }, apiKey);
        return { name, observationKey, status: "completed" as const, ...result };
      } catch (error) {
        return { name, observationKey, status: "error" as const, error: error instanceof Error ? error.message : "Exa Search failed." };
      }
    })));
  }
  return { signal, researchedAt: new Date().toISOString(), observations: people.length, unresolved: unresolved.length, items };
}
