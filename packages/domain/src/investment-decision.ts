import type { PersonRecord } from './person.js';

export const DECISIONS = [
  { value: 'MEET', label: 'Meet', stage: 'FIRST_MEETING' },
  { value: 'DILIGENCE', label: 'Diligence', stage: 'DUE_DILIGENCE' },
  { value: 'TERM_SHEET', label: 'Term sheet', stage: 'TERM_SHEET' },
  { value: 'INVEST', label: 'Invest', stage: 'INVESTED_WON' },
  { value: 'PASS', label: 'Pass', stage: 'PASSED' },
  { value: 'LOST', label: 'Lost', stage: 'LOST' },
  { value: 'WATCH', label: 'Watch', stage: null },
  { value: 'SOURCE', label: 'Return to sourcing', stage: 'SOURCED' },
] as const;

export const STAGES = [
  { value: 'SOURCED', label: 'Sourced' },
  { value: 'FIRST_MEETING', label: 'First meeting' },
  { value: 'DUE_DILIGENCE', label: 'Due diligence' },
  { value: 'TERM_SHEET', label: 'Term sheet' },
  { value: 'INVESTED_WON', label: 'Invested (won)' },
  { value: 'LOST', label: 'Lost' },
  { value: 'PASSED', label: 'Passed' },
] as const;

export const PERSON_STATUSES = [
  { value: 'NEW', label: 'New' },
  { value: 'MEETING', label: 'Meeting' },
  { value: 'WATCHING', label: 'Watching' },
  { value: 'PASS', label: 'Pass' },
] as const;
export const PERSON_DECISIONS = DECISIONS.filter(item => ['MEET', 'WATCH', 'PASS'].includes(item.value));
export const PERSON_DECISION_STATUS = { MEET: 'MEETING', WATCH: 'WATCHING', PASS: 'PASS' } as const;

export type DecisionKind = (typeof DECISIONS)[number]['value'];
export type Stage = (typeof STAGES)[number]['value'];
export type PersonInvestmentStatus = (typeof PERSON_STATUSES)[number]['value'];
export type PersonDecisionKind = keyof typeof PERSON_DECISION_STATUS;
type DecisionInputBase = {
  requestId: string;
  rationale: string;
};
export type DecisionInput = DecisionInputBase & ({
  subjectType: 'deal';
  dealId: string;
  decision: DecisionKind;
  expectedStage: Stage;
} | {
  subjectType: 'person';
  personId: string;
  decision: PersonDecisionKind;
  expectedPersonStatus: PersonInvestmentStatus;
});
export type Deal = {
  id: string;
  name: string;
  stage: Stage;
  updatedAt: string;
  currentInvestmentDecisionId: string | null;
  companyId: string | null;
  pointOfContactId: string | null;
};
export type PersonForDecision = Pick<PersonRecord, 'id' | 'name'> & {
  investmentStatus: PersonInvestmentStatus;
  updatedAt: string;
  currentInvestmentDecisionId: string | null;
  companyId: string | null;
};
export type InvestmentDecision = {
  id: string;
  name: string;
  dealId: string | null;
  personId: string | null;
  companyId: string | null;
  decision: DecisionKind;
  rationale: string;
  fromStage: Stage | null;
  toStage: Stage | null;
  fromPersonStatus: PersonInvestmentStatus | null;
  toPersonStatus: PersonInvestmentStatus | null;
  decidedById: string;
  decidedAt: string;
  status: 'PENDING' | 'APPLIED';
};
export type DecisionStore = {
  getDeal(id: string): Promise<Deal>;
  getPerson(id: string): Promise<PersonForDecision>;
  getDecision(id: string): Promise<InvestmentDecision | null>;
  createDecision(decision: InvestmentDecision): Promise<void>;
  applyDecision(decision: InvestmentDecision, expectedUpdatedAt: string): Promise<boolean>;
  applyPersonDecision(decision: InvestmentDecision, expectedUpdatedAt: string): Promise<boolean>;
  markApplied(id: string): Promise<void>;
};

export class DecisionError extends Error {
  constructor(message: string, public readonly status: number = 400) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseDecisionInput(value: unknown): DecisionInput {
  if (!value || typeof value !== 'object') throw new DecisionError('Enter a decision and rationale.');
  const input = value as Record<string, unknown>;
  if (typeof input.requestId !== 'string' || !UUID.test(input.requestId)) throw new DecisionError('Refresh the form and submit again.');
  if (typeof input.rationale !== 'string' || !input.rationale.trim()) throw new DecisionError('Explain why you are making this decision.');
  if (input.rationale.trim().length > 10000) throw new DecisionError('Keep the rationale within 10,000 characters.');
  const base = { requestId: input.requestId, rationale: input.rationale.trim() };
  if (input.subjectType === 'person') {
    if (typeof input.personId !== 'string' || !UUID.test(input.personId)) throw new DecisionError('Select a valid person.');
    if (input.dealId != null) throw new DecisionError('Record this as either a Person decision or a deal decision.');
    if (!PERSON_DECISIONS.some(item => item.value === input.decision)) throw new DecisionError('Choose Meet, Watch, or Pass for a Person.');
    if (!PERSON_STATUSES.some(item => item.value === input.expectedPersonStatus)) throw new DecisionError('Refresh the Person before recording a decision.');
    return { ...base, subjectType: 'person', personId: input.personId, decision: input.decision as PersonDecisionKind, expectedPersonStatus: input.expectedPersonStatus as PersonInvestmentStatus };
  }
  if (input.subjectType != null && input.subjectType !== 'deal') throw new DecisionError('Select a Person or a deal.');
  if (typeof input.dealId !== 'string' || !UUID.test(input.dealId)) throw new DecisionError('Select a valid deal.');
  if (input.personId != null) throw new DecisionError('Record this as either a Person decision or a deal decision.');
  if (!DECISIONS.some(item => item.value === input.decision)) throw new DecisionError('Select a valid decision.');
  if (!STAGES.some(item => item.value === input.expectedStage)) throw new DecisionError('Refresh the deal before recording a decision.');
  return { ...base,
    subjectType: 'deal',
    dealId: input.dealId as string,
    decision: input.decision as DecisionKind,
    expectedStage: input.expectedStage as Stage,
  };
}

export async function recordInvestmentDecision(
  value: unknown,
  actorId: string | null,
  store: DecisionStore,
  now: () => string,
): Promise<InvestmentDecision> {
  if (!actorId) throw new DecisionError('Sign in as a workspace member to record a decision.', 403);
  const input = parseDecisionInput(value);
  let decision = await store.getDecision(input.requestId);
  const sameSubject = !decision || (input.subjectType === 'person'
    ? decision.personId === input.personId && decision.dealId === null && decision.fromPersonStatus === input.expectedPersonStatus
    : decision.dealId === input.dealId && decision.fromStage === input.expectedStage);
  if (decision && (!sameSubject || decision.decidedById !== actorId ||
    decision.decision !== input.decision || decision.rationale !== input.rationale)) {
    throw new DecisionError('This submission identifier belongs to a different decision. Refresh and try again.', 409);
  }
  if (decision?.status === 'APPLIED') return decision;
  if (input.subjectType === 'person') {
    const person = await store.getPerson(input.personId);
    if (decision && person.currentInvestmentDecisionId === decision.id && person.investmentStatus === decision.toPersonStatus) {
      await store.markApplied(decision.id);
      return { ...decision, status: 'APPLIED' };
    }
    if (person.investmentStatus !== input.expectedPersonStatus) throw new DecisionError('The Person status changed. Refresh and review it before submitting again.', 409);
    if (!decision) {
      decision = {
        id: input.requestId,
        name: `${DECISIONS.find(item => item.value === input.decision)!.label} — ${person.name || 'Unnamed person'}`,
        personId: person.id, dealId: null, companyId: person.companyId,
        decision: input.decision, rationale: input.rationale,
        fromStage: null, toStage: null,
        fromPersonStatus: person.investmentStatus, toPersonStatus: PERSON_DECISION_STATUS[input.decision],
        decidedById: actorId, decidedAt: now(), status: 'PENDING',
      };
      await store.createDecision(decision);
    }
    if (!await store.applyPersonDecision(decision, person.updatedAt)) throw new DecisionError('The decision was saved, but the Person changed before the status could be updated. Refresh and review the saved decision.', 409);
    await store.markApplied(decision.id);
    return { ...decision, status: 'APPLIED' };
  }
  const deal = await store.getDeal(input.dealId);
  if (decision && deal.currentInvestmentDecisionId === decision.id && deal.stage === decision.toStage) {
    await store.markApplied(decision.id);
    return { ...decision, status: 'APPLIED' };
  }
  if (deal.stage !== input.expectedStage) {
    throw new DecisionError('The deal stage changed. Refresh and review it before submitting again.', 409);
  }
  if (!decision) {
    decision = {
      id: input.requestId,
      name: `${DECISIONS.find(item => item.value === input.decision)!.label} — ${deal.name || 'Untitled deal'}`,
      dealId: deal.id,
      personId: deal.pointOfContactId,
      companyId: deal.companyId,
      decision: input.decision,
      rationale: input.rationale,
      fromStage: deal.stage,
      toStage: DECISIONS.find(item => item.value === input.decision)!.stage ?? deal.stage,
      fromPersonStatus: null,
      toPersonStatus: null,
      decidedById: actorId,
      decidedAt: now(),
      status: 'PENDING',
    };
    await store.createDecision(decision);
  }
  if (!await store.applyDecision(decision, deal.updatedAt)) {
    throw new DecisionError('The decision was saved, but the deal changed before its stage could be updated. Refresh and review the saved decision.', 409);
  }
  await store.markApplied(decision.id);
  return { ...decision, status: 'APPLIED' };
}
