import { randomUUID } from 'node:crypto';
import { defineLogicFunction } from 'twenty-sdk/define';
import { enqueueJobs, kv } from 'twenty-sdk/logic-function';
import { readPersonEnrichment, sameProfileValue, startPersonEnrichment } from '@boldcap/research';
import {
  createEnrichmentStore, currentPersonProfile, enrichmentWorkerId, idPattern, personInput,
  pollJobIdForPerson, profileChanges, saveJobIdForPerson, stateKeyForPerson,
  type EnrichmentState,
} from '../adapters/twenty-enrichment';

const pollDelayMs = 60_000;
const pollLimit = 15;

async function schedulePoll(personId: string, poll: number) {
  await enqueueJobs({
    logicFunctionUniversalIdentifier: enrichmentWorkerId,
    jobs: [{ jobId: pollJobIdForPerson(personId, poll), payload: { personId, poll } }],
    delayMs: pollDelayMs,
    retryLimit: 2,
  });
}

async function scheduleSave(personId: string) {
  await enqueueJobs({
    logicFunctionUniversalIdentifier: enrichmentWorkerId,
    jobs: [{ jobId: saveJobIdForPerson(personId), payload: { personId, save: true } }],
    retryLimit: 2,
  });
}

async function saveResult(personId: string, state: Extract<EnrichmentState, { phase: 'finished' }>) {
  const { result } = state;
  if (result.status !== 'completed' || state.writeback?.filledFields) return { status: 'finished' };
  const store = createEnrichmentStore();
  const person = await store.getPerson(personId);
  if (!person) throw new Error('The Person is unavailable for enrichment writeback.');
  const key = stateKeyForPerson(personId);
  const writeback = state.writeback ?? { noteId: randomUUID() };
  if (!state.writeback) await kv.set<EnrichmentState>(key, { ...state, writeback });

  const current = currentPersonProfile(person);
  await store.saveNote(personId, writeback.noteId, result, current);

  const { data, fields } = profileChanges(person, result);
  // If the prior update succeeded before a retry, recover its fields from the CRM.
  const recovered = person.enrichmentStatus === 'ENRICHED' ? (writeback.pendingFields ?? []).filter((field) => {
    const value = result.proposedFields[field]?.value;
    return value && sameProfileValue(field, value, current[field] ?? '');
  }) : [];
  const filledFields = [...new Set([...recovered, ...fields])];
  if (fields.length) {
    await kv.set<EnrichmentState>(key, { ...state, writeback: { noteId: writeback.noteId, pendingFields: filledFields } });
    if (!await store.updatePerson(person, { ...data, enrichmentStatus: 'ENRICHED' })) {
      await kv.set<EnrichmentState>(key, { ...state, writeback: { noteId: writeback.noteId, pendingFields: recovered } });
      throw new Error('The Person changed during enrichment writeback.');
    }
  }
  await kv.set<EnrichmentState>(key, { ...state, writeback: { noteId: writeback.noteId, filledFields } });
  return { status: 'finished' };
}

async function handler(payload: { personId?: unknown; poll?: unknown; save?: unknown }) {
  const { personId, poll, save } = payload;
  if (typeof personId !== 'string' || !idPattern.test(personId) ||
      (save !== undefined && (save !== true || poll !== undefined)) ||
      (poll !== undefined && (typeof poll !== 'number' || !Number.isInteger(poll) || poll < 1 || poll > pollLimit))) {
    return { status: 'invalid' };
  }

  const key = stateKeyForPerson(personId);
  const state = await kv.get<EnrichmentState>(key);
  if (state?.phase === 'finished') {
    if (save) return saveResult(personId, state);
    if (state.result.status === 'completed' && !state.writeback?.filledFields) await scheduleSave(personId);
    return { status: 'finished' };
  }
  if (save) return { status: 'skipped' };

  const apiKey = process.env.PARALLEL_API_KEY?.trim();
  if (!apiKey) throw new Error('Configure the Parallel API key in Investment Decisions app settings.');

  if (poll !== undefined) {
    if (state?.phase !== 'researching') return { status: 'skipped' };
    const result = await readPersonEnrichment(state.run, { apiKey });
    if (result.status !== 'pending') {
      await kv.set<EnrichmentState>(key, { phase: 'finished', result });
      if (result.status === 'completed') await scheduleSave(personId);
      return { status: 'finished' };
    }
    if (poll < pollLimit) {
      await schedulePoll(personId, poll + 1);
      await kv.set<EnrichmentState>(key, { ...state, poll: poll + 1 });
      return { status: 'researching' };
    }
    await kv.set<EnrichmentState>(key, {
      phase: 'finished',
      result: {
        status: 'failed',
        input: state.run.input,
        runId: state.run.runId,
        message: 'Parallel did not complete within the background polling window.',
      },
    });
    return { status: 'finished' };
  }

  if (state?.phase === 'researching') {
    await schedulePoll(personId, 1);
    return { status: 'researching' };
  }

  const store = createEnrichmentStore();
  const person = await store.getPerson(personId);
  if (!person || person.enrichmentStatus !== 'NOT_ATTEMPTED') return { status: 'skipped' };
  const input = personInput(person);
  if (Object.keys(input).length === 0) return { status: 'missing-identifiers' };

  // Reserve the attempt before the external call. An uncertain submission must never be sent again.
  if (!await store.updatePerson(person, { enrichmentStatus: 'ATTEMPTED' })) return { status: 'skipped' };
  const run = await startPersonEnrichment(input, { apiKey });
  if (run.status !== 'started') {
    await kv.set<EnrichmentState>(key, { phase: 'finished', result: run });
    return { status: 'finished' };
  }
  await kv.set<EnrichmentState>(key, { phase: 'researching', run, submittedAt: Date.now(), poll: 1 });
  await schedulePoll(personId, 1);
  return { status: 'researching' };
}

export default defineLogicFunction({
  universalIdentifier: enrichmentWorkerId,
  name: 'run-person-enrichment',
  description: 'Collect Parallel research and save cited notes and confident profile fields in Twenty.',
  timeoutSeconds: 30,
  handler,
});
