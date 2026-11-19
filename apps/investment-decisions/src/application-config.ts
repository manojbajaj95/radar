import { defineApplication } from 'twenty-sdk/define';

import {
  APP_DESCRIPTION,
  APP_DISPLAY_NAME,
  APPLICATION_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineApplication({
  universalIdentifier: APPLICATION_UNIVERSAL_IDENTIFIER,
  displayName: APP_DISPLAY_NAME,
  description: APP_DESCRIPTION,
  applicationVariables: {
    PARALLEL_API_KEY: {
      universalIdentifier: 'f8c5afdf-49d8-4d90-b009-75d3fa6923c9',
      label: 'Parallel API key',
      description: 'Server-side credential for on-demand Person enrichment.',
      isSecret: true,
    },
  },
});
