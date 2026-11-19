import { defineApplicationRole, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import { INVESTMENT_DECISION_OBJECT } from './constants/decision-identifiers';

import {
  APP_DISPLAY_NAME,
  DEFAULT_ROLE_UNIVERSAL_IDENTIFIER,
} from 'src/constants/universal-identifiers';

export default defineApplicationRole({
  universalIdentifier: DEFAULT_ROLE_UNIVERSAL_IDENTIFIER,
  label: `${APP_DISPLAY_NAME} default function role`,
  description: `${APP_DISPLAY_NAME} default function role`,
  recordsPermissions: {
    canReadAllRecords: false,
    canUpdateAllRecords: false,
    canSoftDeleteAllRecords: false,
    canDestroyAllRecords: false,
    objects: [
      { objectUniversalIdentifier: INVESTMENT_DECISION_OBJECT, canReadAllRecords: true, canCreateAllRecords: true, canUpdateAllRecords: true },
      { objectUniversalIdentifier: STANDARD.opportunity.universalIdentifier, canReadAllRecords: true, canUpdateAllRecords: true },
      { objectUniversalIdentifier: STANDARD.person.universalIdentifier, canReadAllRecords: true, canUpdateAllRecords: true },
      { objectUniversalIdentifier: STANDARD.note.universalIdentifier, canReadAllRecords: true, canCreateAllRecords: true },
      { objectUniversalIdentifier: STANDARD.noteTarget.universalIdentifier, canReadAllRecords: true, canCreateAllRecords: true },
      { objectUniversalIdentifier: STANDARD.workspaceMember.universalIdentifier, canReadAllRecords: true },
    ],
  },
  canBeAssignedToUsers: false,
  canBeAssignedToApiKeys: false,
});
