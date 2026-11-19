import { defineField, FieldType, RelationType, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import * as ID from '../constants/decision-identifiers';

export default defineField({
  universalIdentifier: ID.ACTOR_DECISIONS_FIELD,
  objectUniversalIdentifier: STANDARD.workspaceMember.universalIdentifier,
  name: 'investmentDecisions', label: 'Investment decisions', type: FieldType.RELATION, icon: 'IconClipboardCheck',
  relationTargetObjectMetadataUniversalIdentifier: ID.INVESTMENT_DECISION_OBJECT,
  relationTargetFieldMetadataUniversalIdentifier: ID.ACTOR_FIELD,
  universalSettings: { relationType: RelationType.ONE_TO_MANY },
});
