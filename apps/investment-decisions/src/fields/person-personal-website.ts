import { defineField, FieldType, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';

export default defineField({
  universalIdentifier: 'fab68685-5c04-4f2c-8e35-d38a687276af',
  objectUniversalIdentifier: STANDARD.person.universalIdentifier,
  name: 'personalWebsite',
  label: 'Personal Website',
  type: FieldType.LINKS,
  icon: 'IconWorld',
  description: 'Personal website for this person.',
  isNullable: true,
  isUIEditable: true,
});
