import {
  enrichmentProfileFields, sameProfileValue, selectEnrichmentFields, type CompletedPersonEnrichment,
  type EnrichmentBasis, type EnrichmentProfileField, type PersonEnrichmentResult, type PersonEnrichmentRun, type PersonInput,
} from '@boldcap/research';
import { RestApiClient } from 'twenty-client-sdk/rest';
import { graphql } from './twenty-decisions';

type Links = {
  primaryLinkUrl: string | null;
  secondaryLinks: { url: string }[] | null;
};

type Person = {
  id: string;
  updatedAt: string;
  enrichmentStatus: 'NOT_ATTEMPTED' | 'ATTEMPTED' | 'ENRICHED';
  name: { firstName: string; lastName: string };
  jobTitle: string | null;
  linkedinLink: Links | null;
  xLink: Links | null;
  githubLink: Links | null;
  personalWebsite: Links | null;
};

export type EnrichmentState =
  | { phase: 'researching'; run: PersonEnrichmentRun; submittedAt: number; poll?: number }
  | { phase: 'finished'; result: PersonEnrichmentResult; writeback?: {
      noteId: string;
      pendingFields?: EnrichmentProfileField[];
      filledFields?: EnrichmentProfileField[];
    } };

export const enrichmentWorkerId = '633be19d-4c9b-4714-9797-8336546bb365';
export const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const jobIdForPerson = (id: string) => 'person-enrichment-' + id;
export const pollJobIdForPerson = (id: string, poll: number) => jobIdForPerson(id) + '-poll-' + poll;
export const saveJobIdForPerson = (id: string) => jobIdForPerson(id) + '-save';
export const stateKeyForPerson = (id: string) => 'person-enrichment/' + id;

const linkFields = {
  linkedInUrl: 'linkedinLink',
  x: 'xLink',
  github: 'githubLink',
  websiteUrl: 'personalWebsite',
} as const;
type LinkField = keyof typeof linkFields;

function linksValue(links: Links | null): string | undefined {
  return links?.primaryLinkUrl?.trim() || links?.secondaryLinks?.find(({ url }) => url?.trim())?.url?.trim();
}

export function personInput(person: Person): PersonInput {
  const input: PersonInput = {};
  const name = [person.name?.firstName, person.name?.lastName].join(' ').trim();
  if (name) input.name = name;
  for (const field of Object.keys(linkFields) as LinkField[]) {
    const url = linksValue(person[linkFields[field]]);
    if (url) input[field] = url;
  }
  return input;
}

export function createEnrichmentStore() {
  const client = new RestApiClient();
  async function getPeople(ids: string[]): Promise<Map<string, Person>> {
    const { people } = await graphql<{ people: { edges: { node: Person }[] } }>(client,
      `query EnrichmentPeople($ids: [UUID!]!, $first: Int!) {
        people(first: $first, filter: { id: { in: $ids } }) {
          edges { node {
            id updatedAt enrichmentStatus name { firstName lastName } jobTitle
            linkedinLink { primaryLinkUrl secondaryLinks { url } }
            xLink { primaryLinkUrl secondaryLinks { url } }
            githubLink { primaryLinkUrl secondaryLinks { url } }
            personalWebsite { primaryLinkUrl secondaryLinks { url } }
          } }
        }
      }`, { ids, first: ids.length });
    return new Map(people.edges.map(({ node }) => [node.id, node]));
  }

  return {
    getPeople,
    async getPerson(id: string): Promise<Person | null> {
      const people = await getPeople([id]);
      return people.get(id) ?? null;
    },
    async updatePerson(person: Person, data: Record<string, unknown>): Promise<boolean> {
      const result = await graphql<{ updatePeople: { id: string }[] }>(client,
        `mutation UpdateEnrichmentPerson($data: PersonUpdateInput!, $filter: PersonFilterInput!) {
          updatePeople(data: $data, filter: $filter) { id }
        }`, {
          data,
          filter: {
            and: [
              { id: { eq: person.id } },
              { updatedAt: { eq: person.updatedAt } },
              { enrichmentStatus: { eq: person.enrichmentStatus } },
            ],
          },
        });
      return result.updatePeople.length === 1;
    },
    async saveNote(personId: string, noteId: string, result: CompletedPersonEnrichment, current: PersonInput & { jobTitle?: string }) {
      const existing = await graphql<{ note: { id: string } | null; noteTarget: { id: string } | null }>(client,
        `query EnrichmentNote($id: UUID!) {
          note(filter: { id: { eq: $id } }) { id }
          noteTarget(filter: { id: { eq: $id } }) { id }
        }`, { id: noteId });
      if (!existing.note) {
        const { createNote } = await graphql<{ createNote: { id: string } | null }>(client,
          `mutation CreateEnrichmentNote($data: NoteCreateInput!) { createNote(data: $data) { id } }`, {
            data: { id: noteId, title: 'Person enrichment · ' + result.researchedAt.slice(0, 10), bodyV2: { markdown: noteBody(result, current) } },
          });
        if (createNote?.id !== noteId) throw new Error('Twenty did not confirm the enrichment note.');
      }
      if (!existing.noteTarget) {
        const { createNoteTarget } = await graphql<{ createNoteTarget: { id: string } | null }>(client,
          `mutation LinkEnrichmentNote($data: NoteTargetCreateInput!) { createNoteTarget(data: $data) { id } }`, {
            data: { id: noteId, noteId, targetPersonId: personId },
          });
        if (createNoteTarget?.id !== noteId) throw new Error('Twenty did not confirm the Person note link.');
      }
    },
  };
}

export function currentPersonProfile(person: Person) {
  return { ...personInput(person), jobTitle: person.jobTitle?.trim() || undefined };
}

export function profileChanges(person: Person, result: CompletedPersonEnrichment) {
  const fields = selectEnrichmentFields(currentPersonProfile(person), result);
  const data: Record<string, unknown> = {};
  for (const field of fields) {
    const value = result.proposedFields[field]?.value;
    if (!value) continue;

    if (field === 'name') {
      const [firstName, ...lastName] = value.split(/\s+/);
      data.name = { firstName, lastName: lastName.join(' ') };
    } else if (field === 'jobTitle') {
      data.jobTitle = value;
    } else {
      data[linkFields[field]] = { primaryLinkUrl: value };
    }
  }
  return { data, fields };
}

function markdownText(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>~&!{}]/g, '\\$&');
}

function noteBasis(basis: EnrichmentBasis | null): string {
  const confidence = 'Confidence: ' + (basis?.confidence ? markdownText(basis.confidence) : 'unreported');
  const sources = [...new Set(basis?.citations.map(({ url }) => url))].map((url, index) =>
    `[Source ${index + 1}](<${url.replace(/[<>]/g, (character) => encodeURIComponent(character))}>)`,
  );
  return [confidence, ...sources].join(' · ');
}

const findingLabels = {
  employer: 'Employer', education: 'Education', employment: 'Employment history',
  priorVentures: 'Prior ventures', notableProjects: 'Notable projects',
  currentCompany: 'Current company', companyRole: 'Role at company', companyWebsite: 'Company website',
};

function noteBody(result: CompletedPersonEnrichment, current: PersonInput & { jobTitle?: string }): string {
  const lines = [
    `Researched by Parallel on ${markdownText(result.researchedAt)}.`,
    `Identity: ${result.identity.status} · ${noteBasis(result.identity.basis)}`,
  ];
  const summary = result.proposedFields.summary;
  if (result.identity.status === 'matched' && summary?.basis.citations.length) {
    lines.push('### Summary', `${markdownText(summary.value)} (${noteBasis(summary.basis)})`);
  }
  const conflicts = result.conflicts.map((conflict) => typeof conflict === 'string'
    ? markdownText(conflict)
    : `${markdownText(conflict.description)} (${noteBasis(conflict.basis)})`);
  const findings: string[] = [];
  for (const field of Object.keys(enrichmentProfileFields) as EnrichmentProfileField[]) {
    const finding = result.proposedFields[field];
    if (!finding) continue;
    const existing = current[field];
    const label = enrichmentProfileFields[field];
    const value = `${markdownText(finding.value)} (${noteBasis(finding.basis)})`;
    if (!existing) findings.push(`${label}: ${value}`);
    else if (!sameProfileValue(field, existing, finding.value)) {
      conflicts.push(`${label}: Twenty has ${markdownText(existing)}. Parallel found ${value}.`);
    }
  }
  for (const field of Object.keys(findingLabels) as (keyof typeof findingLabels)[]) {
    const finding = result.proposedFields[field];
    for (const { value, basis } of Array.isArray(finding) ? finding : finding ? [finding] : []) {
      findings.push(`${findingLabels[field]}: ${markdownText(value)} (${noteBasis(basis)})`);
    }
  }
  if (conflicts.length) lines.push('### Conflicts', conflicts.map((item) => '- ' + item).join('\n'));
  if (findings.length) {
    lines.push(result.identity.status === 'matched' ? '### Findings' : '### Findings with unverified identity',
      findings.map((item) => '- ' + item).join('\n'));
  }
  return lines.join('\n\n');
}
