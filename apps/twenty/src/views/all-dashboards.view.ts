import {
  defineView,
  ViewOpenRecordIn,
  ViewType,
  ViewVisibility,
} from 'twenty-sdk/define';

export default defineView({
  universalIdentifier: 'a5287e80-5019-547e-b4f3-98da0582077c',
  name: 'All Dashboards',
  objectUniversalIdentifier: '20202020-3840-4b6d-9425-0c5188b05ca8',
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
      universalIdentifier: '267c7931-4423-53ce-adc0-18722263c894',
      fieldMetadataUniversalIdentifier: '20202020-20ee-4091-95dc-44b57eda3a89',
      position: 0,
      isVisible: true,
      size: 200,
    },
    {
      universalIdentifier: '3edb8717-7b0e-5fe3-b01d-cd5218520f87',
      fieldMetadataUniversalIdentifier: '78bc7f2f-9060-571d-a690-de20ac22622b',
      position: 2,
      isVisible: true,
      size: 150,
    },
    {
      universalIdentifier: '5c1f21d7-86f9-5887-a079-293de019cae1',
      fieldMetadataUniversalIdentifier: '4eff9439-378b-5d76-8125-02f3b853de39',
      position: 1,
      isVisible: true,
      size: 150,
    },
    {
      universalIdentifier: 'f5544fd4-5b81-5c73-8ac9-3b543f552857',
      fieldMetadataUniversalIdentifier: 'b99e4d99-8da2-5695-ad10-1d694b81459d',
      position: 3,
      isVisible: true,
      size: 150,
    },
  ],
});
