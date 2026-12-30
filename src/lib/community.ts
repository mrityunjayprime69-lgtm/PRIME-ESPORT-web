import { CommunityChannel } from './types';

export const COMMUNITY_REACTIONS = ['👍', '❤️', '🔥', '🎮', '🚀', '✅'] as const;

export const COMMUNITY_CHANNEL_CATEGORIES = [
  'General',
  'Technology',
  'Esports',
  'Community',
] as const;

export const DEFAULT_COMMUNITY_CHANNELS: Array<
  Pick<
    CommunityChannel,
    'slug' | 'name' | 'description' | 'category' | 'order' | 'visibility' | 'postingPolicy' | 'isDefault'
  >
> = [
  {
    slug: 'general',
    name: 'general',
    description: 'Open discussion for PRIME ESPORT members across technology, projects, and community life.',
    category: 'General',
    order: 1,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'introductions',
    name: 'introductions',
    description: 'Introduce yourself, your skills, interests, and favorite competitive titles.',
    category: 'General',
    order: 2,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'announcements',
    name: 'announcements',
    description: 'Official announcements and company updates published by Owner, Admin, and Editor staff.',
    category: 'General',
    order: 3,
    visibility: 'public',
    postingPolicy: 'staff',
    isDefault: true,
  },
  {
    slug: 'gaming-discussion',
    name: 'gaming-discussion',
    description: 'Discuss game releases, patch notes, mechanics, hardware, and player strategies.',
    category: 'Esports',
    order: 4,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'technology',
    name: 'technology',
    description: 'Engineering news, web platforms, cloud infrastructure, hardware, and digital systems.',
    category: 'Technology',
    order: 5,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'ai-discussion',
    name: 'ai-discussion',
    description: 'Applied artificial intelligence, automation workflows, research papers, and tooling.',
    category: 'Technology',
    order: 6,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'software-development',
    name: 'software-development',
    description: 'Code reviews, architecture patterns, TypeScript, APIs, databases, and open-source projects.',
    category: 'Technology',
    order: 7,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'esports',
    name: 'esports',
    description: 'Competitive scene discussion covering Gaming Tournaments, Gaming Teams, and Esports Competitions.',
    category: 'Esports',
    order: 8,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'help-and-support',
    name: 'help-and-support',
    description: 'Ask questions about PRIME ESPORT platform features, accounts, or tournament logistics.',
    category: 'Community',
    order: 9,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'suggestions',
    name: 'suggestions',
    description: 'Share constructive product ideas, community requests, and improvement feedback.',
    category: 'Community',
    order: 10,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'media-sharing',
    name: 'media-sharing',
    description: 'Share validated screenshots, project previews, UI concepts, and highlights.',
    category: 'Community',
    order: 11,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
  {
    slug: 'off-topic',
    name: 'off-topic',
    description: 'Casual everyday conversations that remain respectful and within community guidelines.',
    category: 'Community',
    order: 12,
    visibility: 'public',
    postingPolicy: 'everyone',
    isDefault: true,
  },
];

export const DEFAULT_COMMUNITY_GUIDELINES = `PRIME COMMUNITY Guidelines

1. Respect Every Member
Harassment, hate speech, personal attacks, doxxing, and disruptive conduct are strictly prohibited.

2. Keep Channels On Topic
Use the matching channel for technology, software development, AI, esports, media, or general discussions.

3. No Spam, Scams, or Gambling
Do not flood messages, promote unauthorized links, share malware, or post gambling/betting/wagering content.

4. Protect Privacy & Security
Never post private emails, passwords, tokens, API keys, or personal information of yourself or others.

5. Authentic Identity Only
Do not impersonate PRIME ESPORT Owner, Admins, Moderators, Editors, or verified members.

6. Enforcement
Authorized moderators may remove inappropriate messages, mute accounts, suspend repeat offenders, and record actions in the immutable moderation log.`;

export const COMMUNITY_ACHIEVEMENTS: Record<string, { label: string; description: string }> = {
  founding_member: { label: 'Founding Member', description: 'Joined PRIME COMMUNITY early.' },
  first_message: { label: 'First Voice', description: 'Posted in a community channel.' },
  contributor: { label: 'Active Contributor', description: 'Shared helpful insights across discussions.' },
  verified_member: { label: 'Verified Member', description: 'Verified by PRIME ESPORT administration.' },
  event_participant: { label: 'Event Participant', description: 'Registered for a community event.' },
  feedback_champion: { label: 'Feedback Champion', description: 'Submitted a suggestion or Q&A entry.' },
  staff_member: { label: 'PRIME Staff', description: 'Authorized PRIME ESPORT team role.' },
};

export function formatRoleLabel(role?: string | null): string {
  switch (role) {
    case 'owner':
      return 'Owner';
    case 'admin':
      return 'Admin';
    case 'moderator':
      return 'Moderator';
    case 'editor':
      return 'Editor';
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

export function getRoleBadgeClass(role?: string | null): string {
  switch (role) {
    case 'owner':
      return 'bg-[#FF1E32]/20 text-[#FF1E32] border-[#FF1E32]/50';
    case 'admin':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'moderator':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40';
    case 'editor':
      return 'bg-purple-500/15 text-purple-300 border-purple-500/40';
    case 'verified_member':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    default:
      return 'bg-white/5 text-[#A1A1AA] border-white/15';
  }
}

export function formatRelativeTime(dateInput?: { toDate?: () => Date } | Date | string | null): string {
  if (!dateInput) return 'just now';
  let date: Date;
  if (typeof dateInput === 'object' && 'toDate' in dateInput && typeof dateInput.toDate === 'function') {
    date = dateInput.toDate();
  } else if (dateInput instanceof Date) {
    date = dateInput;
  } else if (typeof dateInput === 'string') {
    date = new Date(dateInput);
  } else {
    return '';
  }
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function isFutureTimestamp(ts?: { toMillis?: () => number } | null): boolean {
  if (!ts || typeof ts.toMillis !== 'function') return false;
  return ts.toMillis() > Date.now();
}
