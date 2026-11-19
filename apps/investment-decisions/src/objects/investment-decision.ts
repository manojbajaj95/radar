import { defineObject, FieldType, RelationType, OnDeleteAction, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import { DECISIONS, STAGES, PERSON_STATUSES } from '@boldcap/domain';
import * as ID from '../constants/decision-identifiers';

export const NAME_FIELD_UNIVERSAL_IDENTIFIER =
  '4642b6d8-5b37-4080-b8e5-09a9d19268d0';

export default defineObject({
  universalIdentifier: 'eec2a7ba-5c33-45b9-aaac-228c33ccfcb6',
  nameSingular: 'investmentDecision',
  namePlural: 'investmentDecisions',
  labelSingular: 'Investment decision',
  labelPlural: 'Investment decisions',
  icon: 'IconClipboardCheck',
  description: 'Attributed reasons for Person decisions and deal progression. A company or deal is optional for Person decisions.',
  isUICreatable: false,
  isUIEditable: false,
  disabledObjectPermissionActions: ['canUpdateObjectRecords', 'canSoftDeleteObjectRecords', 'canDestroyObjectRecords'],
  labelIdentifierFieldMetadataUniversalIdentifier: NAME_FIELD_UNIVERSAL_IDENTIFIER,
  fields: [
    {
      universalIdentifier: NAME_FIELD_UNIVERSAL_IDENTIFIER,
      type: FieldType.TEXT,
      name: 'name',
      label: 'Name',
      description: 'Name of the investmentDecision',
      icon: 'IconAbc',
    },
    {
      universalIdentifier: ID.DECISION_KIND_FIELD,
      type: FieldType.SELECT,
      name: 'decision', label: 'Decision', icon: 'IconRoute',
      options: DECISIONS.map((item, position) => ({ value: item.value, label: item.label, position, color: 'blue' })),
    },
    {
      universalIdentifier: ID.RATIONALE_FIELD,
      type: FieldType.TEXT,
      name: 'rationale', label: 'Rationale', icon: 'IconNotes',
      description: 'Required: explain why this decision was made, including why we chose to meet.',
    },
    {
      universalIdentifier: ID.FROM_STAGE_FIELD,
      type: FieldType.SELECT,
      name: 'fromStage', label: 'Previous stage', icon: 'IconArrowLeft',
      options: STAGES.map((item, position) => ({ ...item, position, color: 'gray' })),
    },
    {
      universalIdentifier: ID.TO_STAGE_FIELD,
      type: FieldType.SELECT,
      name: 'toStage', label: 'New stage', icon: 'IconArrowRight',
      options: STAGES.map((item, position) => ({ ...item, position, color: 'gray' })),
    },
    { universalIdentifier: ID.DECIDED_AT_FIELD, type: FieldType.DATE_TIME, name: 'decidedAt', label: 'Decision date', icon: 'IconCalendar' },
    {
      universalIdentifier: ID.STATUS_FIELD, type: FieldType.SELECT, name: 'status', label: 'Status update', icon: 'IconCheck',
      options: [
        { value: 'PENDING', label: 'Pending', position: 0, color: 'orange' },
        { value: 'APPLIED', label: 'Applied', position: 1, color: 'green' },
      ],
    },
    {
      universalIdentifier: ID.PERSON_FIELD, type: FieldType.RELATION, name: 'person', label: 'Person', icon: 'IconUser', isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier: STANDARD.person.universalIdentifier,
      relationTargetFieldMetadataUniversalIdentifier: ID.PERSON_DECISIONS_FIELD,
      universalSettings: { relationType: RelationType.MANY_TO_ONE, onDelete: OnDeleteAction.RESTRICT, joinColumnName: 'personId' },
    },
    {
      universalIdentifier: ID.COMPANY_FIELD, type: FieldType.RELATION, name: 'company', label: 'Company', icon: 'IconBuilding', isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier: STANDARD.company.universalIdentifier,
      relationTargetFieldMetadataUniversalIdentifier: ID.COMPANY_DECISIONS_FIELD,
      universalSettings: { relationType: RelationType.MANY_TO_ONE, onDelete: OnDeleteAction.RESTRICT, joinColumnName: 'companyId' },
    },
    {
      universalIdentifier: ID.FROM_PERSON_STATUS_FIELD, type: FieldType.SELECT,
      name: 'fromPersonStatus', label: 'Previous Person status', icon: 'IconArrowLeft', isNullable: true,
      options: PERSON_STATUSES.map((item, position) => ({ ...item, position, color: 'gray' })),
    },
    {
      universalIdentifier: ID.TO_PERSON_STATUS_FIELD, type: FieldType.SELECT,
      name: 'toPersonStatus', label: 'New Person status', icon: 'IconArrowRight', isNullable: true,
      options: PERSON_STATUSES.map((item, position) => ({ ...item, position, color: 'gray' })),
    },
    {
      universalIdentifier: ID.DEAL_FIELD, type: FieldType.RELATION, name: 'deal', label: 'Deal', icon: 'IconTargetArrow',
      isNullable: true,
      relationTargetObjectMetadataUniversalIdentifier: STANDARD.opportunity.universalIdentifier,
      relationTargetFieldMetadataUniversalIdentifier: ID.DEAL_DECISIONS_FIELD,
      universalSettings: { relationType: RelationType.MANY_TO_ONE, onDelete: OnDeleteAction.RESTRICT, joinColumnName: 'dealId' },
    },
    {
      universalIdentifier: ID.ACTOR_FIELD, type: FieldType.RELATION, name: 'decidedBy', label: 'Decision maker', icon: 'IconUser',
      relationTargetObjectMetadataUniversalIdentifier: STANDARD.workspaceMember.universalIdentifier,
      relationTargetFieldMetadataUniversalIdentifier: ID.ACTOR_DECISIONS_FIELD,
      universalSettings: { relationType: RelationType.MANY_TO_ONE, onDelete: OnDeleteAction.RESTRICT, joinColumnName: 'decidedById' },
    },
    {
      universalIdentifier: ID.CURRENT_DEALS_FIELD, type: FieldType.RELATION, name: 'currentForDeals', label: 'Current decision for', icon: 'IconTargetArrow',
      relationTargetObjectMetadataUniversalIdentifier: STANDARD.opportunity.universalIdentifier,
      relationTargetFieldMetadataUniversalIdentifier: ID.CURRENT_DECISION_FIELD,
      universalSettings: { relationType: RelationType.ONE_TO_MANY },
    },
    {
      universalIdentifier: ID.CURRENT_PEOPLE_FIELD, type: FieldType.RELATION, name: 'currentForPeople', label: 'Current decision for people', icon: 'IconUsers',
      relationTargetObjectMetadataUniversalIdentifier: STANDARD.person.universalIdentifier,
      relationTargetFieldMetadataUniversalIdentifier: ID.CURRENT_PERSON_DECISION_FIELD,
      universalSettings: { relationType: RelationType.ONE_TO_MANY },
    },
  ],
});
