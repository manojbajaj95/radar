import {
  defineCommandMenuItem,
  numberOfSelectedRecords,
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD,
} from 'twenty-sdk/define';
import { PERSON_ENRICHMENT_PANEL } from '../constants/enrichment-identifiers';

export default defineCommandMenuItem({
  universalIdentifier: '7d2ed9ce-ed7e-401e-962c-9408850a7bc0',
  label: 'Enrich Person',
  shortLabel: 'Enrich Person',
  isPinned: true,
  availabilityType: 'GLOBAL_OBJECT_CONTEXT',
  availabilityObjectUniversalIdentifier: STANDARD.person.universalIdentifier,
  conditionalAvailabilityExpression: numberOfSelectedRecords <= 1,
  frontComponentUniversalIdentifier: PERSON_ENRICHMENT_PANEL,
});
