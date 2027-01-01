import { Timestamp } from 'firebase/firestore';

export type ContentStatus = 'draft' | 'published' | 'archived';
export type EventStatus = 'draft' | 'open' | 'ongoing' | 'completed' | 'archived';
export type TeamStatus = 'draft' | 'active' | 'inactive' | 'archived';
export type StaffRole = 'owner' | 'admin' | 'editor' | 'moderator' | 'tournament_manager' | 'team_manager';
export type UserRole = 'user' | 'member' | 'verified_member' | 'participant' | StaffRole;
export type ProfileVisibility = 'public' | 'members' | 'private';
export type AvatarSourceType = 'provider' | 'preset' | 'upload' | 'none';
export type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';
export type TicketStatus = 'open' | 'in_progress' | 'waiting_user' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type ContactCategory =
  | 'general'
  | 'software_development'
  | 'digital_innovation'
  | 'technology'
  | 'projects'
  | 'services'
  | 'business'
  | 'esports'
  | 'partnership'
  | 'support'
  | 'other';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  bio?: string;
  photoURL?: string;
  avatarType?: AvatarSourceType;
  profileVisibility?: ProfileVisibility;
  showOnlineStatus?: boolean;
  notifyReplies?: boolean;
  notifyReactions?: boolean;
  notifyAnnouncements?: boolean;
  notifyTournaments?: boolean;
  notifySecurity?: boolean;
  suspended?: boolean;
  suspendedReason?: string;
  suspendedUntil?: Timestamp | null;
  role: UserRole;
  customRoleId?: string;
  locale: string;
  twoFactorEnabled: boolean;
  deletionRequested: boolean;
  deletionRequestedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LoginHistoryEntry {
  id: string;
  provider: string;
  deviceSummary: string;
  createdAt?: Timestamp;
}

export interface AdminRoleRecord {
  uid: string;
  email: string;
  role: StaffRole;
  customRoleId?: string;
  permissions?: string[];
  assignedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomRoleRecord {
  id: string;
  name: string;
  description?: string;
  badgeColor?: string;
  permissions: string[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RoleAuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  targetUid?: string;
  targetEmail?: string;
  action: string;
  previousRole?: string;
  nextRole?: string;
  permissionsChanged?: string[];
  summary: string;
  createdAt?: Timestamp;
}

export interface ProjectItem {
  id: string;
  title: string;
  slug: string;
  summary: string;
  description: string;
  category: string;
  imageUrl?: string;
  externalUrl?: string;
  featured?: boolean;
  status: ContentStatus;
  authorId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ServiceItem {
  id: string;
  title: string;
  slug: string;
  summary: string;
  description: string;
  category: string;
  order: number;
  status: ContentStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TechnologyItem {
  id: string;
  title: string;
  area: string;
  summary: string;
  description: string;
  order: number;
  status: ContentStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CompanyTeamMember {
  id: string;
  name: string;
  role: string;
  bio?: string;
  imageUrl?: string;
  order: number;
  status: ContentStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PartnerItem {
  id: string;
  name: string;
  description?: string;
  logoUrl?: string;
  websiteUrl?: string;
  verified: boolean;
  order: number;
  status: ContentStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NewsPost {
  id: string;
  title: string;
  slug: string;
  summary: string;
  content: string;
  category: string;
  imageUrl?: string;
  status: ContentStatus;
  authorId: string;
  publishedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TournamentItem {
  id: string;
  title: string;
  gameTitle: string;
  description: string;
  rules?: string;
  eligibility?: string;
  registrationOpenDate?: string;
  registrationCloseDate?: string;
  status: EventStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EsportsTeam {
  id: string;
  name: string;
  gameCategory: string;
  description?: string;
  logoUrl?: string;
  managerUid?: string;
  managerName?: string;
  status: TeamStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface EsportsTeamMember {
  id: string;
  teamId: string;
  gamerTag: string;
  role: string;
  bio?: string;
  approved: boolean;
  createdAt?: Timestamp;
}

export interface CompetitionItem {
  id: string;
  title: string;
  gameTitle: string;
  description: string;
  format?: string;
  rules?: string;
  standingsNote?: string;
  status: EventStatus;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RegistrationItem {
  id: string;
  userId: string;
  targetType: 'tournament' | 'competition';
  targetId: string;
  targetTitle: string;
  participantName: string;
  inGameId: string;
  teamName?: string;
  status: RegistrationStatus;
  privacyConsent: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type SubmissionStatus = 'new' | 'reviewed' | 'replied' | 'archived';

export interface ContactMessage {
  id: string;
  referenceId?: string;
  name: string;
  email: string;
  phone?: string;
  organization?: string;
  category: ContactCategory;
  sourceForm?: string;
  sourcePath?: string;
  subject: string;
  message: string;
  status: SubmissionStatus;
  previousStatus?: SubmissionStatus;
  extraDetails?: Record<string, string>;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
  reviewedAt?: Timestamp | string;
  repliedAt?: Timestamp | string;
  archivedAt?: Timestamp | string;
}

export type CentralInboxSourceCollection =
  | 'contactMessages'
  | 'supportTickets'
  | 'registrations'
  | 'users';

export interface CentralInboxRecord {
  uid: string; // `${sourceCollection}:${id}`
  id: string;
  sourceCollection: CentralInboxSourceCollection;
  sourceType: 'enquiry' | 'support_ticket' | 'tournament_registration' | 'user_registration';
  referenceId: string;
  name: string;
  email: string;
  phone?: string;
  organization?: string;
  category: string;
  sourceForm: string;
  sourcePath?: string;
  subject: string;
  message: string;
  status: SubmissionStatus;
  originalStatus: string;
  previousStatus?: SubmissionStatus;
  extraDetails?: Record<string, string>;
  createdAtIso: string | null;
  updatedAtIso: string | null;
  reviewedAtIso?: string | null;
  repliedAtIso?: string | null;
  archivedAtIso?: string | null;
  canUpdateStatus: boolean;
  canDelete: boolean;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  userId: string;
  userEmail?: string;
  subject: string;
  category: 'account' | 'technical' | 'esports' | 'billing' | 'general';
  priority: TicketPriority;
  status: TicketStatus;
  description: string;
  assignedTo?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TicketReply {
  id: string;
  ticketId: string;
  authorUid: string;
  authorName: string;
  isStaff: boolean;
  message: string;
  createdAt?: Timestamp;
}

export interface UserNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'account' | 'esports' | 'support' | 'system';
  read: boolean;
  createdAt?: Timestamp;
}

export interface SiteSettings {
  heroHeading?: string;
  heroSubtitle?: string;
  aboutIntro?: string;
  aboutMission?: string;
  aboutVision?: string;
  aboutHistory?: string;
  contactEmail?: string;
  discordUrl?: string;
  socialYoutube?: string;
  socialX?: string;
  socialInstagram?: string;
  socialGithub?: string;
  privacyPolicyDraft?: string;
  termsDraft?: string;
  cookiePolicyDraft?: string;
  accountDeletionDraft?: string;
  esportsRulesDraft?: string;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  summary: string;
  createdAt?: Timestamp;
}

export interface SystemConfigStatus {
  firebaseAuth: boolean;
  firestoreDatabase: boolean;
  gmailOAuthProxy: boolean;
  geminiAI: boolean;
  geminiModel: string;
  standaloneGoogleOAuth: boolean;
  resendEmail: boolean;
  ownerBootstrapConfigured: boolean;
  cloudflareD1PackageIncluded: boolean;
  productionUrlConfigured: boolean;
}

// ---- PRIME COMMUNITY HUB TYPES ----

export type CommunityVisibility = 'public' | 'members';
export type CommunityPostingPolicy = 'everyone' | 'verified' | 'staff';

export interface CommunityChannel {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  order: number;
  visibility: CommunityVisibility;
  postingPolicy: CommunityPostingPolicy;
  isDefault: boolean;
  pinnedMessageId?: string;
  messageCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityMember {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: string;
  badge?: string;
  bio?: string;
  verifiedMember: boolean;
  mutedUntil?: Timestamp | null;
  suspendedUntil?: Timestamp | null;
  achievements: string[];
  messageCount: number;
  joinedAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityMemberPrivateState {
  blockedUserIds: string[];
  readChannelMap: Record<string, number>;
  readAnnouncementIds: string[];
  notifyReplies: boolean;
  notifyReactions: boolean;
  notifyAnnouncements: boolean;
  notifyEvents: boolean;
  notifyPolls: boolean;
  notifyModeration: boolean;
  updatedAt?: Timestamp;
}

export interface CommunityMessage {
  id: string;
  channelId: string;
  authorUid: string;
  authorName: string;
  authorPhoto?: string;
  authorRole: string;
  authorBadge?: string;
  content: string;
  attachmentUrl?: string;
  attachmentName?: string;
  replyToId?: string;
  replyToAuthor?: string;
  replyToSnippet?: string;
  reactions: Record<string, string[]>;
  pinned: boolean;
  deleted: boolean;
  editedAt?: Timestamp | null;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityAnnouncement {
  id: string;
  title: string;
  body: string;
  category: string;
  imageUrl?: string;
  important: boolean;
  pinned: boolean;
  authorUid: string;
  authorName: string;
  authorRole: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityPollOption {
  id: string;
  label: string;
}

export interface CommunityPoll {
  id: string;
  question: string;
  description?: string;
  options: CommunityPollOption[];
  status: 'open' | 'closed';
  authorUid: string;
  authorName: string;
  endsAt?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityPollVote {
  userId: string;
  optionId: string;
  createdAt?: Timestamp;
}

export interface CommunityEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  eventDate: string;
  locationOrUrl?: string;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  maxAttendees?: number;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityEventRegistration {
  userId: string;
  displayName: string;
  note?: string;
  status: 'registered' | 'cancelled';
  createdAt?: Timestamp;
}

export interface CommunitySuggestion {
  id: string;
  type: 'suggestion' | 'qa';
  title: string;
  body: string;
  authorUid: string;
  authorName: string;
  status: 'open' | 'planned' | 'answered' | 'closed';
  staffResponse?: string;
  upvoters: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityReport {
  id: string;
  targetType: 'message' | 'user';
  targetId: string;
  channelId?: string;
  targetAuthorUid?: string;
  targetSnippet?: string;
  reason: string;
  details?: string;
  reporterUid: string;
  reporterName: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  resolutionNote?: string;
  resolvedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CommunityModLog {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetUid?: string;
  targetId?: string;
  reason?: string;
  durationHours?: number;
  createdAt?: Timestamp;
}

export interface CommunityNotification {
  id: string;
  userId: string;
  actorUid?: string;
  type: 'reply' | 'reaction' | 'announcement' | 'event' | 'poll' | 'moderation' | 'system';
  title: string;
  message: string;
  linkChannel?: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface CommunitySettings {
  welcomeHeading?: string;
  welcomeMessage?: string;
  guidelines?: string;
  slowModeSeconds?: number;
  allowAttachments?: boolean;
  updatedAt?: Timestamp;
}

// ---- USER-CREATED TOURNAMENT SYSTEM TYPES ----

export type UserTournamentFormat =
  | 'single_elimination'
  | 'double_elimination'
  | 'round_robin'
  | 'group_stage'
  | 'group_knockout'
  | 'custom';

export type UserTournamentStatus =
  | 'pending_approval'
  | 'open'
  | 'closed'
  | 'ongoing'
  | 'completed'
  | 'cancelled'
  | 'rejected';

export interface UserTournament {
  id: string;
  name: string;
  gameName: string;
  description: string;
  bannerUrl?: string;
  format: UserTournamentFormat;
  participationType: 'solo' | 'team';
  minParticipants: number;
  maxParticipants: number;
  registrationOpenAt?: string;
  registrationCloseAt?: string;
  tournamentDate: string;
  timezone: string;
  rules: string;
  scheduleNotes?: string;
  visibility: 'public' | 'private';
  status: UserTournamentStatus;
  cancelReason?: string;
  featured: boolean;
  organizerUid: string;
  organizerName: string;
  organizerAvatar?: string;
  participantCount?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TournamentParticipant {
  id: string;
  tournamentId: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  inGameId: string;
  teamName?: string;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TournamentTeamRecord {
  id: string;
  tournamentId: string;
  name: string;
  captainUid: string;
  captainName: string;
  memberNames: string[];
  createdAt?: Timestamp;
}

export interface TournamentMatchRecord {
  id: string;
  tournamentId: string;
  matchKey: string;
  stage: 'winners' | 'losers' | 'grand_final' | 'group' | 'knockout' | 'custom';
  groupName?: string;
  round: number;
  position: number;
  participantAId?: string;
  participantAName: string;
  participantBId?: string;
  participantBName: string;
  scoreA: number | null;
  scoreB: number | null;
  winnerId?: string;
  winnerName?: string;
  nextMatchKey?: string;
  nextSlot?: 'A' | 'B';
  loserNextMatchKey?: string;
  loserNextSlot?: 'A' | 'B';
  status: 'scheduled' | 'completed' | 'bye';
  scheduledAt?: string;
  notes?: string;
  updatedBy?: string;
  updatedAt?: Timestamp;
}

export interface TournamentUpdatePost {
  id: string;
  tournamentId: string;
  authorUid: string;
  authorName: string;
  title: string;
  body: string;
  createdAt?: Timestamp;
}

export interface TournamentReportRecord {
  id: string;
  tournamentId: string;
  tournamentName: string;
  reporterUid: string;
  reporterName: string;
  reason: string;
  details?: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  resolutionNote?: string;
  resolvedBy?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface TournamentPlatformSettings {
  requireApproval?: boolean;
  allowedCategories?: string[];
  updatedAt?: Timestamp;
}
