import { defineCommandMenuItem, numberOfSelectedRecords, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import { RECORD_COMMAND, RECORD_FORM } from '../constants/decision-identifiers';

export default defineCommandMenuItem({
  universalIdentifier: RECORD_COMMAND,
  label: 'Record investment decision', shortLabel: 'Record decision',
  isPinned: true,
  availabilityType: 'GLOBAL_OBJECT_CONTEXT',
  availabilityObjectUniversalIdentifier: STANDARD.opportunity.universalIdentifier,
  conditionalAvailabilityExpression: numberOfSelectedRecords <= 1,
  frontComponentUniversalIdentifier: RECORD_FORM,
});
