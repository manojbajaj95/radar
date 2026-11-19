import * as ID from '../constants/decision-identifiers';
import { defineView } from 'twenty-sdk/define';

export default defineView({
  universalIdentifier: 'a9f805c7-52be-4425-9f00-096094b030ff',
  name: 'Investment decisions',
  objectUniversalIdentifier: 'eec2a7ba-5c33-45b9-aaac-228c33ccfcb6',
  type: 'TABLE',
  icon: 'IconTable',
  position: 0,
  fields: [
    { universalIdentifier: 'd70a5c71-6c7f-4894-b111-dd7c786b3295', fieldMetadataUniversalIdentifier: '4642b6d8-5b37-4080-b8e5-09a9d19268d0', position: 0, isVisible: true, size: 180 },
    { universalIdentifier: '7a40a065-3093-4b20-9b08-fbd21a8ce8c1', fieldMetadataUniversalIdentifier: ID.DEAL_FIELD, position: 3, isVisible: true, size: 180 },
    { universalIdentifier: 'f0689073-e79d-49cd-ac85-dd5a60e86520', fieldMetadataUniversalIdentifier: ID.DECISION_KIND_FIELD, position: 4, isVisible: true, size: 180 },
    { universalIdentifier: '503b83e1-42eb-4167-a181-4e3113cc6812', fieldMetadataUniversalIdentifier: ID.RATIONALE_FIELD, position: 5, isVisible: true, size: 320 },
    { universalIdentifier: 'e1014627-418d-41fb-b6e5-03290f597d3f', fieldMetadataUniversalIdentifier: ID.ACTOR_FIELD, position: 6, isVisible: true, size: 180 },
    { universalIdentifier: 'c92584a6-ccc0-46e4-8edc-2ceb9efc16b9', fieldMetadataUniversalIdentifier: ID.DECIDED_AT_FIELD, position: 7, isVisible: true, size: 180 },
    { universalIdentifier: '3a338ec6-2c51-4537-b520-df07c33370d2', fieldMetadataUniversalIdentifier: ID.FROM_STAGE_FIELD, position: 8, isVisible: true, size: 180 },
    { universalIdentifier: '9e3f1819-3045-49f2-b946-c08cc11a7ab3', fieldMetadataUniversalIdentifier: ID.TO_STAGE_FIELD, position: 9, isVisible: true, size: 180 },
    { universalIdentifier: 'a9405b24-0b2f-482a-a00b-d61d4fe3e730', fieldMetadataUniversalIdentifier: ID.STATUS_FIELD, position: 10, isVisible: true, size: 180 },
    { universalIdentifier: 'e1bc984d-d839-465f-a644-70ee4430e000', fieldMetadataUniversalIdentifier: ID.PERSON_FIELD, position: 1, isVisible: true, size: 180 },
    { universalIdentifier: 'c37ca67f-bea5-4d50-b97d-d7aacca26d3b', fieldMetadataUniversalIdentifier: ID.COMPANY_FIELD, position: 2, isVisible: true, size: 180 },
    { universalIdentifier: '6c69d17c-135c-4478-99f1-6ef98afe062d', fieldMetadataUniversalIdentifier: ID.FROM_PERSON_STATUS_FIELD, position: 11, isVisible: true, size: 180 },
    { universalIdentifier: '34ae89eb-c4f9-4627-984c-7e05f399da2e', fieldMetadataUniversalIdentifier: ID.TO_PERSON_STATUS_FIELD, position: 12, isVisible: true, size: 180 },
  ],
});
