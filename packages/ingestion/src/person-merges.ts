import type { DatabaseSync } from 'node:sqlite';
import { personRecordSchema, personSchema } from '@boldcap/domain/person';
import { exaPersonResearchSchema } from '@boldcap/research/exa';
import { z } from 'zod';
import { writeRadarDatabase } from './database.ts';
import { conflictingHuggingFaceOwner, identifierOwnerQuery, identifierOwners, profileIdentifiers } from './person-identifiers.ts';
import { corroboratedProfiles } from './person-research.ts';

export function canonicalPersonId(db: DatabaseSync, version: number, id: string) {
  if (version < 12) return id;
  const row = db.prepare('SELECT person_id FROM person_merges WHERE previous_id = ?').get(id);
  return typeof row?.person_id === 'string' ? row.person_id : id;
}

const distinct = <T>(items: T[]) => [...new Map(items.map((item) => [JSON.stringify(item), item])).values()];

function reconsiderConflicts(db: DatabaseSync, survivorId: string) {
  const observations = db.prepare(`
    SELECT signal_url, observation_key, observed_profile_json,
      (SELECT checkpoint_json FROM scout_jobs
       WHERE job_key = json_array('enrich', 'observation', signal_url, observation_key)) AS checkpoint_json
    FROM signal_people WHERE resolution_status = 'conflict' AND person_id IS NULL
  `).all();
  const ownerQuery = db.prepare(identifierOwnerQuery);
  const link = db.prepare(`
    UPDATE signal_people SET person_id = ?, resolution_status = 'linked' WHERE signal_url = ? AND observation_key = ?
  `);
  let linked = 0;
  for (const row of observations) {
    const person = personSchema.parse(JSON.parse(String(row.observed_profile_json)));
    const checkpoint = exaPersonResearchSchema.safeParse(row.checkpoint_json ? JSON.parse(String(row.checkpoint_json)) : null);
    const links = checkpoint.success ? corroboratedProfiles(checkpoint.data) : [];
    const identifiers = profileIdentifiers({ ...person, links: [...(person.links ?? []), ...links] }, String(row.signal_url));
    const owners = identifierOwners(identifiers, ownerQuery);
    if (owners.size === 1 && owners.has(survivorId) && !conflictingHuggingFaceOwner(db, identifiers)) {
      link.run(survivorId, row.signal_url, row.observation_key);
      linked++;
    }
  }
  return linked;
}

export function mergeRadarPeople(path: string, keepId: string, duplicateId: string, evidence: string) {
  const evidenceUrl = z.httpUrl().parse(evidence);
  if (keepId === duplicateId) throw new Error('Choose two different People.');
  return writeRadarDatabase(path, (db) => {
    const survivorId = canonicalPersonId(db, 12, keepId);
    if (survivorId === duplicateId) throw new Error('The selected IDs already point to the same Person.');
    const existing = db.prepare('SELECT person_id FROM person_merges WHERE previous_id = ?').get(duplicateId);
    if (existing?.person_id === survivorId) return { personId: survivorId, alreadyMerged: true };
    if (existing) throw new Error('The duplicate already belongs to another Person. Inspect its current profile first.');
    const find = db.prepare('SELECT * FROM people WHERE id = ?');
    const survivor = find.get(survivorId);
    const duplicate = find.get(duplicateId);
    if (!survivor || !duplicate) throw new Error('Both People must exist in this Radar database.');
    const survivorProfile = personRecordSchema.parse({ ...JSON.parse(String(survivor.profile_json)), id: survivorId, name: survivor.name });
    const duplicateProfile = personRecordSchema.parse({ ...JSON.parse(String(duplicate.profile_json)), id: duplicateId, name: duplicate.name });
    const profile = {
      ...JSON.parse(String(duplicate.profile_json)), ...JSON.parse(String(survivor.profile_json)),
      aliases: [...new Set([...survivorProfile.aliases, duplicateProfile.name, ...duplicateProfile.aliases])]
        .filter((name) => name !== survivorProfile.name),
      links: distinct([...survivorProfile.links, ...duplicateProfile.links]),
      education: distinct([...survivorProfile.education, ...duplicateProfile.education]),
      companyAffiliations: distinct([...survivorProfile.companyAffiliations, ...duplicateProfile.companyAffiliations]),
    };
    const duplicateEnrichment = db.prepare('SELECT * FROM person_exa_enrichments WHERE person_id = ?').get(duplicateId);
    const now = new Date().toISOString();
    db.prepare('INSERT INTO person_merges VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      duplicateId, survivorId, evidenceUrl, now, JSON.stringify(duplicate), JSON.stringify(survivor),
      duplicateEnrichment ? JSON.stringify(duplicateEnrichment) : null,
    );
    db.prepare('UPDATE person_merges SET person_id = ? WHERE person_id = ?').run(survivorId, duplicateId);
    for (const table of ['person_identifiers', 'signal_people', 'founder_reviews', 'scout_author_enrichments', 'scout_exa_jobs', 'chat_threads', 'human_reviews', 'pipeline_stage_changes']) {
      db.prepare(`UPDATE ${table} SET person_id = ? WHERE person_id = ?`).run(survivorId, duplicateId);
    }
    if (duplicateEnrichment) {
      if (db.prepare('SELECT 1 FROM person_exa_enrichments WHERE person_id = ?').get(survivorId)) {
        db.prepare('DELETE FROM person_exa_enrichments WHERE person_id = ?').run(duplicateId);
      } else {
        db.prepare('UPDATE person_exa_enrichments SET person_id = ? WHERE person_id = ?').run(survivorId, duplicateId);
      }
    }
    const notes = [...new Set([survivor.notes, duplicate.notes].filter((value) => typeof value === 'string' && value.trim()))].join('\n\n');
    db.prepare('UPDATE people SET profile_json = ?, summary = ?, notes = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(profile), survivor.summary || duplicate.summary, notes || null, now, survivorId,
    );
    db.prepare('UPDATE people SET tag_overrides = json_patch(?, tag_overrides), auto_tags = NULL WHERE id = ?')
      .run(duplicate.tag_overrides, survivorId);
    db.prepare('DELETE FROM people WHERE id = ?').run(duplicateId);
    const linked = reconsiderConflicts(db, survivorId);
    return { personId: survivorId, alreadyMerged: false, linked };
  });
}
