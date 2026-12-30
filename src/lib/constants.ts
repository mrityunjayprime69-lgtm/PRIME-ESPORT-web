export const COMPANY = {
  name: 'PRIME ESPORT',
  email: 'primeesportbusiness@gmail.com',
  discordUrl: 'https://discord.gg/VVCjeqga2N',
  tagline: 'Technology, software development and digital innovation powering the next generation of digital experiences.',
  bootstrapOwnerEmails: [
    'mrityunjay.prime69@gmail.com',
    'sbb521523@gmail.com',
    'primeesportbusiness@gmail.com',
  ],
};

export const DEFAULT_POLICY_DRAFTS = {
  privacyPolicy: `Draft — Owner Review Required Before Publication

1. Overview
PRIME ESPORT collects only the information necessary to operate user accounts, process contact enquiries, run PRIME COMMUNITY discussions, manage support tickets, and administer esports and user-created tournaments.

2. Information Collected
• Account credentials and identity details from your chosen sign-in provider (Google or PRIME Email/Password).
• Custom profile details you choose to provide (display name, bio, avatar image or preset, visibility preference, and notification settings).
• Security records such as email verification status and basic login history (provider, device summary, timestamp).
• Contact form enquiries, community posts, support ticket threads, and tournament registrations submitted with explicit consent.

3. Profile Privacy & Visibility Controls
• Private email addresses, passwords, tokens, and OAuth secrets are NEVER exposed on public profiles, community directories, or tournament participant lists.
• You control whether your profile is Public, Members-Only, or Private in Dashboard > Privacy & Security.
• Online status visibility and notification categories can be toggled individually.

4. Uploaded Media & Avatar Security
• Uploaded avatars and tournament banners are validated server-side for file type (PNG, JPEG, WebP, GIF) and size (maximum 2 MB). Malicious or disguised files are rejected.

5. Data Retention, Rights & Deletion
• Users may request account deletion from Dashboard > Security. Requests are queued for authorized Owner/Admin review before permanent removal.
• PRIME ESPORT never sells personal information.

6. Contact
For privacy enquiries, email primeesportbusiness@gmail.com.`,

  termsOfService: `Draft — Owner Review Required Before Publication

1. Acceptance of Terms
By accessing PRIME ESPORT, creating an account, joining PRIME COMMUNITY, or organizing/entering a tournament, you agree to comply with these terms and all posted guidelines.

2. Company Identity
PRIME ESPORT operates as a technology and digital innovation company with a dedicated esports division covering Gaming Tournaments, Gaming Teams, and Esports Competitions.

3. Accounts, Security & Roles
• You are responsible for securing your sign-in credentials and linked accounts.
• Platform authority is strictly governed by server-enforced roles: Owner, Admin, Moderator, Editor, Tournament Manager, Verified Member, Member, and Visitor.
• The Owner retains final authority over platform-wide permissions, role assignments, and security settings. Unauthorized attempts to escalate privileges are prohibited.

4. User-Created Tournaments & Fair Play
• Registered users may create tournaments and manage entries, schedules, brackets, and results for tournaments they organize.
• Organizers are accountable for transparent rules, accurate results, and respectful moderation.
• Gambling, betting, wagering, unauthorized entry fees, fake participants, and fabricated match results are strictly prohibited.
• Owner and authorized Tournament Managers may intervene to resolve disputes, correct audited records, or remove fraudulent tournaments.

5. Prohibited Conduct
Harassment, hate speech, impersonation, spam, malicious file uploads, privacy violations, and unauthorized access attempts may result in message removal, suspension, or permanent ban.

6. Amendments
These terms may be updated by the company Owner through Admin Settings prior to formal legal review.`,

  cookiePolicy: `Draft — Owner Review Required Before Publication

1. Purpose of Storage & Cookies
PRIME ESPORT uses essential browser storage solely to maintain interface preferences such as selected language and text direction (LTR/RTL).

2. Authentication State
Sensitive Workspace access tokens are held strictly in memory during an active session and are not written to localStorage.

3. Analytics & Advertising
No third-party advertising trackers or fabricated analytics scripts are enabled by default.

4. Managing Preferences
You may clear site storage or revoke active sessions through your browser settings and User Dashboard at any time.`,

  accountDeletion: `Draft — Owner Review Required Before Publication

How to Request Account Deletion
1. Sign in to your PRIME ESPORT account.
2. Open Dashboard > Security.
3. Submit an Account Deletion Request and confirm the action.

What Happens Next
Your request is recorded in our administrative queue so an authorized administrator can review active registrations or open support tickets and permanently remove personal account records where legally permissible. You may also contact primeesportbusiness@gmail.com directly.`,

  esportsRules: `Draft — Owner Review Required Before Publication

PRIME ESPORT Esports Division Participation Standards

1. Scope
The Esports Division encompasses Gaming Tournaments, Gaming Teams, and Esports Competitions. PRIME ESPORT does not offer gambling, betting, wagering, or casino features.

2. Eligibility & Registration
Participants must provide accurate in-game identifiers and accept registration privacy terms before entering open events.

3. Fair Play & Conduct
Cheating, match manipulation, account sharing, harassment, or abuse of staff and fellow competitors may result in immediate disqualification and account suspension.

4. Verified Results Only
Standings and competition results are published only after review and verification by authorized esports moderators or administrators.`,
};

export const TECHNOLOGY_CORE_AREAS = [
  {
    num: '01',
    title: 'Software Development',
    area: 'Engineering',
    summary: 'Full-stack web platforms, resilient backend APIs, and maintainable TypeScript architectures built for real-world scale.',
  },
  {
    num: '02',
    title: 'Web Technology',
    area: 'Platforms',
    summary: 'Mobile-first interfaces, edge-ready deployments, clean accessibility standards, and fast global content delivery.',
  },
  {
    num: '03',
    title: 'Artificial Intelligence',
    area: 'Applied AI',
    summary: 'Practical visual understanding, structured reasoning pipelines, and server-side AI workflows integrated responsibly into products.',
  },
  {
    num: '04',
    title: 'Automation',
    area: 'Operations',
    summary: 'Workflow orchestration, notification pipelines, structured moderation queues, and repeatable administrative systems.',
  },
  {
    num: '05',
    title: 'Digital Engineering',
    area: 'Systems',
    summary: 'Role-based security models, persistent schema design, audit trails, and end-to-end operational integrity.',
  },
  {
    num: '06',
    title: 'Research & Development',
    area: 'Innovation',
    summary: 'Iterative prototyping and technical exploration connecting modern software engineering with interactive competitive formats.',
  },
];

export const CORE_VALUES = [
  {
    title: 'Engineering Precision',
    body: 'We build clear, secure, maintainable systems rather than fragile templates or inflated claims.',
  },
  {
    title: 'Transparent Operations',
    body: 'Every published record, partner entry, team profile, and competition result reflects verified company data.',
  },
  {
    title: 'Mobile-First Accessibility',
    body: 'Products are engineered to perform reliably across smartphones, tablets, laptops, and desktop displays.',
  },
  {
    title: 'Responsible Innovation',
    body: 'Technology, AI capabilities, and competitive esports formats are developed with explicit user privacy and security boundaries.',
  },
];

export function isValidHttpUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100) || 'item';
}
