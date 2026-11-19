import { defineField, FieldType } from 'twenty-sdk/define';

export default defineField({
  universalIdentifier: '3ddba88a-2f25-47e5-abfd-04e088bcac3e',
  name: 'githubLink',
  label: 'GitHub',
  icon: 'IconBrandGithub',
  type: FieldType.LINKS,
  isNullable: true,
  isUIEditable: true,
  objectUniversalIdentifier: '20202020-e674-48e5-a542-72570eee7213',
  description: 'GitHub profile URL for this person.',
});
