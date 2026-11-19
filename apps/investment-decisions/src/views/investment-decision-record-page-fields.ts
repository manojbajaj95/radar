import * as ID from '../constants/decision-identifiers';
import { defineView } from 'twenty-sdk/define';

export default defineView({
  universalIdentifier: '08f3e8cb-46f7-45d2-be94-8a7e63e0b8fc',
  name: 'investment-decision-record-page-fields',
  objectUniversalIdentifier: 'eec2a7ba-5c33-45b9-aaac-228c33ccfcb6',
  type: 'FIELDS_WIDGET',
  icon: 'IconListDetails',
  position: 0,
  fields: [
    { universalIdentifier: '9caaaf60-9f1c-4e4e-b543-945d5db420e0', fieldMetadataUniversalIdentifier: '4642b6d8-5b37-4080-b8e5-09a9d19268d0', position: 0, isVisible: true, size: 180 },
    { universalIdentifier: '385199c1-2816-4a82-894b-4037e559ea08', fieldMetadataUniversalIdentifier: ID.DEAL_FIELD, position: 3, isVisible: true, size: 180 },
    { universalIdentifier: '65e64963-143d-4643-9fc5-0da4e5e4b7aa', fieldMetadataUniversalIdentifier: ID.DECISION_KIND_FIELD, position: 4, isVisible: true, size: 180 },
    { universalIdentifier: '27950cb3-55b7-4f20-854d-522d7cf5c1d1', fieldMetadataUniversalIdentifier: ID.RATIONALE_FIELD, position: 5, isVisible: true, size: 320 },
    { universalIdentifier: 'cd155b2f-c8fd-4230-9c05-3230d361a489', fieldMetadataUniversalIdentifier: ID.ACTOR_FIELD, position: 6, isVisible: true, size: 180 },
    { universalIdentifier: '3a326c65-2a6a-45ea-baa2-e0e13666fd8b', fieldMetadataUniversalIdentifier: ID.DECIDED_AT_FIELD, position: 7, isVisible: true, size: 180 },
    { universalIdentifier: 'a0d22c91-3bd4-447b-8641-1ba8791beb24', fieldMetadataUniversalIdentifier: ID.FROM_STAGE_FIELD, position: 8, isVisible: true, size: 180 },
    { universalIdentifier: '41972610-501f-4f55-8d3d-8d7b7390593d', fieldMetadataUniversalIdentifier: ID.TO_STAGE_FIELD, position: 9, isVisible: true, size: 180 },
    { universalIdentifier: 'fc0fc63f-9010-4cdd-99d4-f83a2243bac9', fieldMetadataUniversalIdentifier: ID.STATUS_FIELD, position: 10, isVisible: true, size: 180 },
    { universalIdentifier: 'cea588db-1ad9-4913-82ae-5b7a7d013d74', fieldMetadataUniversalIdentifier: ID.PERSON_FIELD, position: 1, isVisible: true, size: 180 },
    { universalIdentifier: '450c3aad-be22-4e32-8c0a-1c48f67cd330', fieldMetadataUniversalIdentifier: ID.COMPANY_FIELD, position: 2, isVisible: true, size: 180 },
    { universalIdentifier: 'ae80a3ee-9a86-4a4a-b271-105c539f1a5f', fieldMetadataUniversalIdentifier: ID.FROM_PERSON_STATUS_FIELD, position: 11, isVisible: true, size: 180 },
    { universalIdentifier: '9144b822-a11e-4a94-80c6-2df0b6a5d22a', fieldMetadataUniversalIdentifier: ID.TO_PERSON_STATUS_FIELD, position: 12, isVisible: true, size: 180 },
  ],
});
