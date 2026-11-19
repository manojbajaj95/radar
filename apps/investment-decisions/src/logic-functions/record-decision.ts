import { defineLogicFunction } from 'twenty-sdk/define';
import { Response, type RoutePayload, type LogicFunctionExecutionContext } from 'twenty-sdk/logic-function';
import { DecisionError, recordInvestmentDecision } from '@boldcap/domain';
import { createDecisionStore } from '../adapters/twenty-decisions';
import { SAVE_FUNCTION } from '../constants/decision-identifiers';

export async function handler(event: RoutePayload, context: LogicFunctionExecutionContext) {
  try {
    const decision = await recordInvestmentDecision(event.body, context.workspaceMemberId, createDecisionStore(), () => new Date().toISOString());
    return { decision };
  } catch (error) {
    if (error instanceof DecisionError) return new Response({ message: error.message }, { status: error.status });
    console.error('Investment decision could not be completed:', error instanceof Error ? error.message : 'Unknown error');
    return new Response({ message: 'Could not complete the decision. Refresh to check whether it was saved, then retry the same submission.' }, { status: 500 });
  }
}

export default defineLogicFunction({
  universalIdentifier: SAVE_FUNCTION,
  name: 'record-investment-decision',
  description: 'Record an attributed rationale and safely update a Person status or deal stage.',
  handler,
  timeoutSeconds: 30,
  httpRouteTriggerSettings: { path: '/investment-decisions/record', httpMethod: 'POST', isAuthRequired: true },
});
