import { defineLogicFunction } from 'twenty-sdk/define';
import { enqueueJobs, getJobs, kv, Response, type LogicFunctionExecutionContext } from 'twenty-sdk/logic-function';
import {
  createEnrichmentStore, enrichmentWorkerId, idPattern, jobIdForPerson, personInput,
  pollJobIdForPerson, saveJobIdForPerson, stateKeyForPerson, type EnrichmentState,
} from '../adapters/twenty-enrichment';

type Input = { action?: unknown; personIds?: unknown };
const maxPeople = 20;

function parseIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > maxPeople) return null;
  if (!value.every((id): id is string => typeof id === 'string' && idPattern.test(id))) return null;
  return [...new Set(value.map((id) => id.toLowerCase()))];
}

async function handler(event: Input & { body?: Input }, context: LogicFunctionExecutionContext) {
  if (!context.workspaceMemberId) return new Response({ message: 'Sign in to Twenty.' }, { status: 401 });
  const input = event.body ?? event;
  const store = createEnrichmentStore();

  const ids = parseIds(input.personIds);
  if (!ids || (input.action !== 'queue' && input.action !== 'status')) {
    return new Response({ message: 'Provide action queue or status and 1–20 Person IDs.' }, { status: 400 });
  }
  const people = await store.getPeople(ids);

  if (input.action === 'status') {
    const existingIds = ids.filter((id) => people.has(id));
    const states = new Map(await Promise.all(existingIds.map(async (id) =>
      [id, await kv.get<EnrichmentState>(stateKeyForPerson(id))] as const,
    )));
    const readyToSave = existingIds.filter((id) => {
      const state = states.get(id);
      return state?.phase === 'finished' && state.result.status === 'completed' && !state.writeback?.filledFields;
    });
    const jobIds = existingIds.flatMap((id) => {
      const state = states.get(id);
      if (state?.phase === 'finished') return [];
      if (state?.phase === 'researching') return [jobIdForPerson(id), pollJobIdForPerson(id, state.poll ?? 1)];
      return [jobIdForPerson(id)];
    }).concat(readyToSave.map(saveJobIdForPerson));
    const jobs = new Map(jobIds.length ? (await getJobs(jobIds)).map((job) => [job.jobId, job]) : []);
    // Reopening a legacy result or recovering an interrupted enqueue uses the stored research.
    const pendingSaves = readyToSave.filter((id) => !jobs.has(saveJobIdForPerson(id)));
    if (pendingSaves.length) {
      await enqueueJobs({
        logicFunctionUniversalIdentifier: enrichmentWorkerId,
        retryLimit: 2,
        jobs: pendingSaves.map((personId) => ({ jobId: saveJobIdForPerson(personId), payload: { personId, save: true } })),
      });
    }
    const rows = ids.map((personId) => {
      const person = people.get(personId);
      if (!person) return { personId, status: 'unavailable' };
      const state = states.get(personId);
      const job = jobs.get(jobIdForPerson(personId));
      const pollJob = state?.phase === 'researching'
        ? jobs.get(pollJobIdForPerson(personId, state.poll ?? 1))
        : undefined;
      const result = state?.phase === 'finished' ? state.result : null;
      const writeback = state?.phase === 'finished' ? state.writeback : undefined;
      const saving = result?.status === 'completed' && !writeback?.filledFields;
      const saveJob = saving ? jobs.get(saveJobIdForPerson(personId)) : undefined;
      const status = saving ? 'saving' : state?.phase ?? job?.state ?? 'idle';
      return {
        personId,
        enrichmentStatus: person.enrichmentStatus,
        status,
        ...(state?.phase === 'researching' ? {
          runId: state.run.runId,
          submittedAt: new Date(state.submittedAt).toISOString(),
          submissionJobState: job?.state,
          pollJobState: pollJob?.state,
        } : {}),
        ...(result?.status === 'completed' ? {
          identityStatus: result.identity.status,
          filledFields: writeback?.filledFields,
          saveJobState: saveJob?.state,
          noteId: writeback?.filledFields ? writeback.noteId : undefined,
        } : {}),
        ...(result && result.status !== 'completed' ? { message: result.message } : {}),
      };
    });
    return { rows };
  }

  const rows = ids.map((personId) => {
    const person = people.get(personId);
    if (!person) return { personId, status: 'unavailable' };
    if (person.enrichmentStatus !== 'NOT_ATTEMPTED') return { personId, status: 'skipped-already-attempted' };
    if (Object.keys(personInput(person)).length === 0) return { personId, status: 'missing-identifiers' };
    return { personId, status: 'eligible' };
  });
  const eligible = rows.filter(({ status }) => status === 'eligible');
  if (eligible.length) {
    if (!process.env.PARALLEL_API_KEY?.trim()) {
      return new Response({ message: 'Configure the Parallel API key in Investment Decisions app settings.' }, { status: 503 });
    }
    const queued = await enqueueJobs({
      logicFunctionUniversalIdentifier: enrichmentWorkerId,
      retryLimit: 2,
      jobs: eligible.map(({ personId }) => ({ jobId: jobIdForPerson(personId), payload: { personId } })),
    });
    for (const row of eligible) {
      row.status = queued.jobIds.includes(jobIdForPerson(row.personId)) ? 'queued' : 'queue-not-confirmed';
    }
  }
  return { rows };
}

export default defineLogicFunction({
  universalIdentifier: '81485ffd-d44c-41c4-86d7-48184d115c6d',
  name: 'person-enrichment',
  description: 'Queue up to 20 people or check research, notes, and automatic profile updates.',
  timeoutSeconds: 30,
  handler,
  httpRouteTriggerSettings: { path: '/person-enrichment', httpMethod: 'POST', isAuthRequired: true },
});
