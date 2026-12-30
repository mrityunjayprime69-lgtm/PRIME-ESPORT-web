export type PlatformRole =
  | 'owner'
  | 'admin'
  | 'moderator'
  | 'editor'
  | 'tournament_manager'
  | 'verified_member'
  | 'member'
  | 'visitor';

export type PermissionKey =
  | 'manage_users'
  | 'manage_community'
  | 'moderate_messages'
  | 'manage_tournaments'
  | 'manage_announcements'
  | 'manage_content'
  | 'manage_reports'
  | 'manage_support'
  | 'view_audit_logs'
  | 'suspend_accounts'
  | 'manage_settings';

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
  group: 'Administration' | 'Community' | 'Tournaments' | 'Content';
}

export const ALL_PERMISSIONS: PermissionMeta[] = [
  {
    key: 'manage_users',
    label: 'Manage Users',
    description: 'View user list, review deletion requests, and manage standard account records.',
    group: 'Administration',
  },
  {
    key: 'suspend_accounts',
    label: 'Suspend & Restore Accounts',
    description: 'Temporarily suspend or restore non-owner accounts violating platform rules.',
    group: 'Administration',
  },
  {
    key: 'manage_settings',
    label: 'Manage Site Settings',
    description: 'Edit public website copy, social links, and policy drafts.',
    group: 'Administration',
  },
  {
    key: 'view_audit_logs',
    label: 'View Audit Logs',
    description: 'Read immutable security, moderation, and role change audit logs.',
    group: 'Administration',
  },
  {
    key: 'manage_community',
    label: 'Manage Community Channels',
    description: 'Create, edit, and organize PRIME COMMUNITY channels and settings.',
    group: 'Community',
  },
  {
    key: 'moderate_messages',
    label: 'Moderate Chats & Warnings',
    description: 'Remove inappropriate messages, pin posts, mute members, and moderate tournament discussions.',
    group: 'Community',
  },
  {
    key: 'manage_reports',
    label: 'Review Reports Queue',
    description: 'Triage, resolve, or dismiss community and tournament reports.',
    group: 'Community',
  },
  {
    key: 'manage_support',
    label: 'Manage Support Tickets',
    description: 'Reply to, assign, and resolve member support tickets.',
    group: 'Community',
  },
  {
    key: 'manage_tournaments',
    label: 'Manage Tournaments',
    description: 'Approve, feature, remove fraudulent tournaments, resolve disputes, and correct match records.',
    group: 'Tournaments',
  },
  {
    key: 'manage_announcements',
    label: 'Manage Announcements',
    description: 'Publish, pin, edit, and delete official PRIME announcements.',
    group: 'Content',
  },
  {
    key: 'manage_content',
    label: 'Manage Website Content',
    description: 'Create and edit projects, services, technology, news, and esports division pages.',
    group: 'Content',
  },
];

export const ALL_PERMISSION_KEYS: PermissionKey[] = ALL_PERMISSIONS.map((p) => p.key);

export const ASSIGNABLE_ROLES: Array<{ value: PlatformRole; label: string; description: string }> = [
  {
    value: 'admin',
    label: 'Admin',
    description: 'Elevated staff role with Owner-configurable permissions (never automatically full Owner authority).',
  },
  {
    value: 'moderator',
    label: 'Moderator',
    description: 'Community and discussion moderation, report triage, and temporary restrictions.',
  },
  {
    value: 'editor',
    label: 'Editor',
    description: 'Content publishing for news, announcements, projects, and technology pages.',
  },
  {
    value: 'tournament_manager',
    label: 'Tournament Manager',
    description: 'Oversees user-created tournaments, approvals, disputes, and verified match records.',
  },
  {
    value: 'verified_member',
    label: 'Verified Member',
    description: 'Trusted community member eligible to post in verified-only channels.',
  },
  {
    value: 'member',
    label: 'Member',
    description: 'Standard signed-in account with profile customization and tournament creation.',
  },
];

export const DEFAULT_ROLE_PERMISSIONS: Record<string, PermissionKey[]> = {
  owner: ALL_PERMISSION_KEYS,
  // Admins do NOT automatically receive every Owner permission; Owner grants specific permissions.
  admin: [
    'manage_community',
    'moderate_messages',
    'manage_announcements',
    'manage_reports',
    'manage_support',
  ],
  moderator: ['moderate_messages', 'manage_reports'],
  editor: ['manage_content', 'manage_announcements'],
  tournament_manager: ['manage_tournaments', 'manage_reports'],
  team_manager: ['manage_tournaments'],
  verified_member: [],
  member: [],
  user: [],
  participant: [],
  visitor: [],
};

export function resolveEffectivePermissions(
  role?: string | null,
  assignedPermissions?: PermissionKey[] | null,
  customRolePermissions?: PermissionKey[] | null
): Set<PermissionKey> {
  if (role === 'owner') {
    return new Set(ALL_PERMISSION_KEYS);
  }
  const perms = new Set<PermissionKey>();
  if (Array.isArray(assignedPermissions) && assignedPermissions.length > 0) {
    assignedPermissions.forEach((p) => {
      if (ALL_PERMISSION_KEYS.includes(p)) perms.add(p);
    });
  } else if (role && DEFAULT_ROLE_PERMISSIONS[role]) {
    DEFAULT_ROLE_PERMISSIONS[role].forEach((p) => perms.add(p));
  }
  if (Array.isArray(customRolePermissions)) {
    customRolePermissions.forEach((p) => {
      if (ALL_PERMISSION_KEYS.includes(p)) perms.add(p);
    });
  }
  return perms;
}

export function formatPlatformRoleLabel(role?: string | null): string {
  switch (role) {
    case 'owner':
      return 'Owner';
    case 'admin':
      return 'Admin';
    case 'moderator':
      return 'Moderator';
    case 'editor':
      return 'Editor';
    case 'tournament_manager':
      return 'Tournament Manager';
    case 'team_manager':
      return 'Team Manager';
    case 'verified_member':
      return 'Verified Member';
    case 'member':
    case 'user':
    case 'participant':
      return 'Member';
    default:
      return 'Visitor';
  }
}

export function getPlatformRoleBadgeClass(role?: string | null): string {
  switch (role) {
    case 'owner':
      return 'bg-[#FF1E32]/20 text-[#FF1E32] border-[#FF1E32]/50';
    case 'admin':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'moderator':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40';
    case 'editor':
      return 'bg-purple-500/15 text-purple-300 border-purple-500/40';
    case 'tournament_manager':
      return 'bg-orange-500/15 text-orange-300 border-orange-500/40';
    case 'verified_member':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    default:
      return 'bg-white/5 text-[#A1A1AA] border-white/15';
  }
}
