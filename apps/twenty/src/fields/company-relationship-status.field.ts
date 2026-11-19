import { defineField, FieldType } from 'twenty-sdk/define';

export default defineField({
  universalIdentifier: '88dd5b34-6242-4666-a0e6-b51fb5342579',
  type: FieldType.SELECT,
  name: 'relationshipStatus',
  label: 'Relationship status',
  icon: 'IconHeartHandshake',
  options: [
    {
      id: 'e0644902-0433-41a9-8d2a-4158cf602b02',
      value: 'SOURCING',
      label: 'Sourcing',
      position: 0,
      color: 'gray',
    },
    {
      id: 'bb27bbcc-f390-49d4-b4d1-b96d31bea2c2',
      value: 'EVALUATING',
      label: 'Evaluating',
      position: 1,
      color: 'gray',
    },
    {
      id: '97666cea-6f1d-4d88-b2c9-a6ed1beddf7c',
      value: 'PORTFOLIO',
      label: 'Portfolio',
      position: 2,
      color: 'gray',
    },
    {
      id: '86bb082b-9762-4644-bc62-e2cb979f0a9e',
      value: 'PASSED',
      label: 'Passed',
      position: 3,
      color: 'gray',
    },
  ],
  defaultValue: null,
  isUIEditable: true,
  isNullable: true,
  isUnique: false,
  isSearchable: false,
  isAuditLogged: true,
  isLabelSyncedWithName: false,
  objectUniversalIdentifier: '20202020-b374-4779-a561-80086cb2e17f',
  universalSettings: null,
});
