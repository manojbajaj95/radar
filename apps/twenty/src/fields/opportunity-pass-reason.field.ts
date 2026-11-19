import { defineField, FieldType } from 'twenty-sdk/define';

export default defineField({
  universalIdentifier: 'ca2fbde9-1e8a-412a-b700-942262fb3426',
  type: FieldType.TEXT,
  name: 'passReason',
  label: 'Pass reason',
  description: 'Reason an opportunity was passed; populate when stage is Passed.',
  icon: 'IconNotes',
  options: null,
  defaultValue: null,
  isUIEditable: true,
  isNullable: true,
  isUnique: false,
  isSearchable: false,
  isAuditLogged: true,
  isLabelSyncedWithName: false,
  objectUniversalIdentifier: '20202020-9549-49dd-b2b2-883999db8938',
  universalSettings: null,
});
