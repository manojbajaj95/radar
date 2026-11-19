import { defineCommandMenuItem, numberOfSelectedRecords, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import { PERSON_RECORD_COMMAND, RECORD_FORM } from '../constants/decision-identifiers';

export default defineCommandMenuItem({
  universalIdentifier: PERSON_RECORD_COMMAND,
  label: 'Record investment decision', shortLabel: 'Record decision',
  isPinned: true,
  availabilityType: 'GLOBAL_OBJECT_CONTEXT',
  availabilityObjectUniversalIdentifier: STANDARD.person.universalIdentifier,
  conditionalAvailabilityExpression: numberOfSelectedRecords <= 1,
  frontComponentUniversalIdentifier: RECORD_FORM,
});
