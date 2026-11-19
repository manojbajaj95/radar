import { defineView, ViewType, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import { PEOPLE_STATUS_VIEW, PERSON_STATUS_FIELD } from '../constants/decision-identifiers';

export default defineView({
  universalIdentifier: PEOPLE_STATUS_VIEW,
  name: 'By status',
  objectUniversalIdentifier: STANDARD.person.universalIdentifier,
  type: ViewType.KANBAN,
  icon: 'IconLayoutKanban',
  position: 2,
  mainGroupByFieldMetadataUniversalIdentifier: PERSON_STATUS_FIELD,
  shouldHideEmptyGroups: false,
  groups: [
    { universalIdentifier: '284814ff-c845-4122-bb4b-3d534ad4ad6b', fieldValue: 'NEW', position: 0, isVisible: true },
    { universalIdentifier: '8b204dfb-78e5-4410-addf-b670bba5dc7a', fieldValue: 'MEETING', position: 1, isVisible: true },
    { universalIdentifier: '2e6f7cae-65a8-4158-8559-63e6518acbf6', fieldValue: 'WATCHING', position: 2, isVisible: true },
    { universalIdentifier: 'be75f136-dbd7-41bf-9e0a-2728542a8df3', fieldValue: 'PASS', position: 3, isVisible: true },
  ],
  fields: [
    { universalIdentifier: '74ebde4b-1dcb-47d8-8339-0a6cd1108165', fieldMetadataUniversalIdentifier: STANDARD.person.fields.name.universalIdentifier, position: 0, isVisible: true, size: 200 },
    { universalIdentifier: 'ed39e11f-da8c-44dd-927c-ffb68aa625a1', fieldMetadataUniversalIdentifier: PERSON_STATUS_FIELD, position: 1, isVisible: true, size: 150 },
    { universalIdentifier: '963c545e-d2ee-44d9-970f-2bb10dfcff08', fieldMetadataUniversalIdentifier: STANDARD.person.fields.jobTitle.universalIdentifier, position: 2, isVisible: true, size: 200 },
  ],
});
