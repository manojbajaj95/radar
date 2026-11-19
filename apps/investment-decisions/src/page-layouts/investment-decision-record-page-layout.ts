import { definePageLayout, PageLayoutTabLayoutMode, PageLayoutType } from 'twenty-sdk/define';

export default definePageLayout({
  universalIdentifier: '6a62cd1e-f067-4dd0-8350-b3af2c4a6f8f',
  name: 'Default Investment decision Layout',
  type: PageLayoutType.RECORD_PAGE,
  objectUniversalIdentifier: 'eec2a7ba-5c33-45b9-aaac-228c33ccfcb6',
  tabs: [
    {
      universalIdentifier: '141456b7-7713-4030-9766-5054415da01a',
      title: 'Home',
      position: 10,
      icon: 'IconHome',
      layoutMode: PageLayoutTabLayoutMode.VERTICAL_LIST,
      widgets: [
        {
          universalIdentifier: '8c98dd31-7c77-4068-a0df-30f46403e31d',
          title: 'Fields',
          type: 'FIELDS',
          configuration: {
            configurationType: 'FIELDS',
            viewUniversalIdentifier: '08f3e8cb-46f7-45d2-be94-8a7e63e0b8fc',
          },
        },
      ],
    },
    {
      universalIdentifier: '63fc893a-4b85-4504-b354-2a3206ac0e35',
      title: 'Timeline',
      position: 20,
      icon: 'IconTimelineEvent',
      layoutMode: PageLayoutTabLayoutMode.VERTICAL_LIST,
      widgets: [
        {
          universalIdentifier: '0d1f2c38-4176-4364-a0f5-f7d662d20fc9',
          title: 'Timeline',
          type: 'TIMELINE',
          configuration: {
            configurationType: 'TIMELINE',
          },
        },
      ],
    },
  ],
});
