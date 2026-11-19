import { defineField, FieldType } from 'twenty-sdk/define';

export default defineField({
  universalIdentifier: 'dc518a9d-4939-4799-bede-a7763ff7e722',
  type: FieldType.EMAILS,
  name: 'emails',
  label: 'Emails',
  description: 'Primary and additional company email addresses.',
  icon: 'IconMail',
  options: null,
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
