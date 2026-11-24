import { RestApiClient } from 'twenty-client-sdk/rest';
import type { Deal, PersonForDecision, DecisionStore, InvestmentDecision } from '@boldcap/domain';

type GraphqlResult<T> = { data?: T; errors?: { message: string }[] };
export async function graphql<T>(client: RestApiClient, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const result = await client.post<GraphqlResult<T>>('/graphql', { query, variables });
  if (result.errors?.length) throw new Error(result.errors.map(error => error.message).join('; '));
  if (!result.data) throw new Error('Twenty returned no data.');
  return result.data;
}

export function createDecisionStore(): DecisionStore {
  const user = new RestApiClient();
  const application = new RestApiClient({ runAs: 'application' });
  return {
    async getDeal(id) {
      const result = await graphql<{ opportunity: Deal | null }>(user,
        `query Deal($id: UUID!) { opportunity(filter: { id: { eq: $id } }) { id name stage updatedAt currentInvestmentDecisionId companyId pointOfContactId } }`, { id });
      if (!result.opportunity) throw new Error('This deal is unavailable. Refresh and check your access.');
      return result.opportunity;
    },
    async getPerson(id) {
      const result = await graphql<{ person: (Omit<PersonForDecision, 'name'> & { name: { firstName: string; lastName: string } }) | null }>(user,
        `query Person($id: UUID!) { person(filter: { id: { eq: $id } }) { id name { firstName lastName } investmentStatus updatedAt currentInvestmentDecisionId companyId } }`, { id });
      if (!result.person) throw new Error('This Person is unavailable. Refresh and check your access.');
      return { ...result.person, name: `${result.person.name.firstName} ${result.person.name.lastName}`.trim() };
    },
    async getDecision(id) {
      const result = await graphql<{ investmentDecisions: { edges: { node: InvestmentDecision }[] } }>(application,
        `query Decision($id: UUID!) { investmentDecisions(first: 1, filter: { id: { eq: $id } }) { edges { node { id name dealId personId companyId decision rationale fromStage toStage fromPersonStatus toPersonStatus decidedById decidedAt status } } } }`, { id });
      return result.investmentDecisions.edges[0]?.node ?? null;
    },
    async createDecision(decision) {
      await graphql(application,
        `mutation CaptureDecision($data: InvestmentDecisionCreateInput!) { createInvestmentDecision(data: $data) { id } }`, { data: decision });
    },
    async applyDecision(decision, expectedUpdatedAt) {
      if (!decision.dealId || !decision.fromStage || !decision.toStage) throw new Error('A deal decision needs a deal and stages.');
      const data: Record<string, unknown> = { stage: decision.toStage, currentInvestmentDecisionId: decision.id };
      if (decision.decision === 'PASS') data.passReason = decision.rationale;
      const result = await graphql<{ updateOpportunities: { id: string }[] }>(user,
        `mutation ApplyDecision($data: OpportunityUpdateInput!, $filter: OpportunityFilterInput!) { updateOpportunities(data: $data, filter: $filter) { id } }`, {
          data,
          filter: { and: [{ id: { eq: decision.dealId } }, { stage: { eq: decision.fromStage } }, { updatedAt: { eq: expectedUpdatedAt } }] },
        });
      return result.updateOpportunities.length === 1;
    },
    async applyPersonDecision(decision, expectedUpdatedAt) {
      if (!decision.personId || !decision.fromPersonStatus || !decision.toPersonStatus || decision.dealId) throw new Error('A Person decision needs a Person and statuses.');
      const result = await graphql<{ updatePeople: { id: string }[] }>(user,
        `mutation ApplyPersonDecision($data: PersonUpdateInput!, $filter: PersonFilterInput!) { updatePeople(data: $data, filter: $filter) { id } }`, {
          data: { investmentStatus: decision.toPersonStatus, currentInvestmentDecisionId: decision.id },
          filter: { and: [{ id: { eq: decision.personId } }, { investmentStatus: { eq: decision.fromPersonStatus } }, { updatedAt: { eq: expectedUpdatedAt } }] },
        });
      return result.updatePeople.length === 1;
    },
    async markApplied(id) {
      await graphql(application,
        `mutation MarkApplied($id: UUID!) { updateInvestmentDecision(id: $id, data: { status: APPLIED }) { id } }`, { id });
    },
  };
}
