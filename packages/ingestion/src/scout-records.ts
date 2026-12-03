import { createHash } from "node:crypto";
import type { Signal, SignalWithPeople } from "@boldcap/domain/signal";

export const signalColumns = "url, source, title, occurred_at, first_seen_at, last_seen_at, extra_json";
export const observationColumns =
  "signal_url, observation_key, observed_profile_json, person_id, resolution_status, first_seen_at, last_seen_at";

export const signalUpsert = `
ON CONFLICT (url) DO UPDATE SET
  source = CASE WHEN excluded.last_seen_at >= last_seen_at THEN excluded.source ELSE source END,
  title = CASE WHEN excluded.last_seen_at >= last_seen_at THEN excluded.title ELSE title END,
  occurred_at = CASE WHEN excluded.last_seen_at >= last_seen_at THEN excluded.occurred_at ELSE occurred_at END,
  first_seen_at = min(first_seen_at, excluded.first_seen_at),
  last_seen_at = max(last_seen_at, excluded.last_seen_at),
  extra_json = CASE WHEN excluded.last_seen_at >= last_seen_at THEN excluded.extra_json ELSE extra_json END
`;

export const observationUpsert = `
ON CONFLICT (signal_url, observation_key) DO UPDATE SET
  person_id = excluded.person_id,
  resolution_status = excluded.resolution_status,
  first_seen_at = min(first_seen_at, excluded.first_seen_at),
  last_seen_at = max(last_seen_at, excluded.last_seen_at)
`;

export function scoutSignalValues(signal: Signal) {
  const seenAt = new Date(signal.observedAt).toISOString();
  return [signal.url, signal.source, signal.title, signal.occurredAt ?? null, seenAt, seenAt, JSON.stringify(signal.extra)];
}

export function* scoutObservations(people: SignalWithPeople["people"]) {
  const profileCounts = new Map<string, number>();
  for (const person of people) {
    const profileJson = JSON.stringify(person);
    const occurrence = (profileCounts.get(profileJson) ?? 0) + 1;
    profileCounts.set(profileJson, occurrence);
    const key = createHash("sha256").update(JSON.stringify([profileJson, occurrence])).digest("hex");
    yield { person, profileJson, key };
  }
}
