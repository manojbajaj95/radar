import { defineField, FieldType, RelationType, OnDeleteAction, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import * as ID from '../constants/decision-identifiers';

export default defineField({
  universalIdentifier: ID.CURRENT_PERSON_DECISION_FIELD,
  objectUniversalIdentifier: STANDARD.person.universalIdentifier,
  name: 'currentInvestmentDecision', label: 'Current investment decision', type: FieldType.RELATION, icon: 'IconClipboardCheck',
  relationTargetObjectMetadataUniversalIdentifier: ID.INVESTMENT_DECISION_OBJECT,
  relationTargetFieldMetadataUniversalIdentifier: ID.CURRENT_PEOPLE_FIELD,
  universalSettings: { relationType: RelationType.MANY_TO_ONE, onDelete: OnDeleteAction.RESTRICT, joinColumnName: 'currentInvestmentDecisionId' },
});
