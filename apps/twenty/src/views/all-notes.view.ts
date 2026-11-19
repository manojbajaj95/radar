import {
  defineView,
  ViewOpenRecordIn,
  ViewType,
  ViewVisibility,
} from 'twenty-sdk/define';

export default defineView({
  universalIdentifier: '43437b7f-30cd-59f2-adaa-144c25598b47',
  name: 'All Notes',
  objectUniversalIdentifier: '20202020-0b00-45cd-b6f6-6cd806fc6804',
  type: ViewType.TABLE,
  icon: 'IconTable',
  position: 1,
  isCompact: false,
  visibility: ViewVisibility.WORKSPACE,
  openRecordIn: ViewOpenRecordIn.SIDE_PANEL,
  shouldHideEmptyGroups: false,
  shouldDisplayGroupsAsTabs: false,
  groupLoadLimit: 8,
  fields: [
    {
      universalIdentifier: '34288f63-b2d5-5410-a041-11d3d3792f62',
      fieldMetadataUniversalIdentifier: '3cd4e20a-867a-5006-8e83-d889fa0044d2',
      position: 4,
      isVisible: true,
      size: 150,
    },
    {
      universalIdentifier: '46d371f9-d0d8-5252-92f1-cfcf547aa25d',
      fieldMetadataUniversalIdentifier: '20202020-a7bb-4d94-be51-8f25181502c8',
      position: 2,
      isVisible: true,
      size: 150,
    },
    {
      universalIdentifier: '7a7618d0-d767-5e98-ae87-50d63d2d4f0a',
      fieldMetadataUniversalIdentifier: 'bd6e9fe4-133e-591c-bc96-ffee85cf44b9',
      position: 3,
      isVisible: true,
      size: 150,
    },
    {
      universalIdentifier: '908704ed-41bc-5413-b8f6-73a28ce7767e',
      fieldMetadataUniversalIdentifier: '20202020-faeb-4c76-8ba6-ccbb0b4a965f',
      position: 0,
      isVisible: true,
      size: 210,
    },
    {
      universalIdentifier: '932eb625-234b-5911-8362-bd5caf32de49',
      fieldMetadataUniversalIdentifier: '20202020-1f25-43fe-8b00-af212fdde823',
      position: 1,
      isVisible: true,
      size: 150,
    },
  ],
});
