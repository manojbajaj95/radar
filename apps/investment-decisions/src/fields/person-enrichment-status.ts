import { defineField, FieldType, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';

export default defineField({
  universalIdentifier: 'fa04e1ca-8381-4850-aacb-00051368113c',
  objectUniversalIdentifier: STANDARD.person.universalIdentifier,
  name: 'enrichmentStatus',
  label: 'Enrichment',
  type: FieldType.SELECT,
  icon: 'IconSparkles',
  description: 'Tracks whether research was attempted and whether enrichment filled any profile fields.',
  isNullable: false,
  defaultValue: "'NOT_ATTEMPTED'",
  options: [
    { value: 'NOT_ATTEMPTED', label: 'Not attempted', position: 0, color: 'gray' },
    { value: 'ATTEMPTED', label: 'Attempted', position: 1, color: 'orange' },
    { value: 'ENRICHED', label: 'Enriched', position: 2, color: 'green' },
  ],
});
