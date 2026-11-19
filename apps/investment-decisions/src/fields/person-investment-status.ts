import { defineField, FieldType, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import { PERSON_STATUS_FIELD } from '../constants/decision-identifiers';

export default defineField({
  universalIdentifier: PERSON_STATUS_FIELD,
  objectUniversalIdentifier: STANDARD.person.universalIdentifier,
  name: 'investmentStatus', label: 'Status', type: FieldType.SELECT, icon: 'IconRoute',
  description: 'Founder relationship status, independent of any company or deal. Record a decision to retain the reason for a change.',
  isNullable: false,
  defaultValue: "'NEW'",
  options: [
    { value: 'NEW', label: 'New', position: 0, color: 'blue' },
    { value: 'MEETING', label: 'Meeting', position: 1, color: 'purple' },
    { value: 'WATCHING', label: 'Watching', position: 2, color: 'orange' },
    { value: 'PASS', label: 'Pass', position: 3, color: 'gray' },
  ],
});
