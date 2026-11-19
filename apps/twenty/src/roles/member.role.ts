import { defineRole } from 'twenty-sdk/define';

export default defineRole({
  universalIdentifier: '20202020-a8a6-47ae-be79-e3601fa46a8e',
  label: 'Member',
  description: 'Member role',
  icon: 'IconUser',
  canUpdateAllSettings: false,
  canAccessAllTools: true,
  canAccessAllAgentChatChannels: true,
  canBeAssignedToUsers: true,
  canBeAssignedToAgents: false,
  canBeAssignedToApiKeys: false,
  recordsPermissions: {
    canReadAllRecords: true,
    canCreateAllRecords: true,
    canUpdateAllRecords: true,
    canSoftDeleteAllRecords: true,
    canDestroyAllRecords: true,
  },
});
