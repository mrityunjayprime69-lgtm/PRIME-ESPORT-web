import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  FormEvent,
  ChangeEvent,
  KeyboardEvent,
} from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  query,
  orderBy,
  limit,
  where,
  onSnapshot,
  serverTimestamp,
  increment,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Hash,
  Home,
  Megaphone,
  BarChart3,
  Calendar,
  Lightbulb,
  Users,
  Bell,
  Shield,
  Search,
  Send,
  Paperclip,
  X,
  Pin,
  Reply,
  Pencil,
  Trash2,
  Flag,
  Lock,
  ShieldCheck,
  CheckCircle2,
  ThumbsUp,
  Menu,
  VolumeX,
  Ban,
  Sparkles,
  ExternalLink,
  AlertTriangle,
  Settings,
} from 'lucide-react';
import { db, formatTimestamp } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import {
  CommunityChannel,
  CommunityMember,
  CommunityMemberPrivateState,
  CommunityMessage,
  CommunityAnnouncement,
  CommunityPoll,
  CommunityPollVote,
  CommunityEvent,
  CommunityEventRegistration,
  CommunitySuggestion,
  CommunityNotification,
  CommunitySettings,
} from '../lib/types';
import {
  COMMUNITY_REACTIONS,
  COMMUNITY_CHANNEL_CATEGORIES,
  DEFAULT_COMMUNITY_CHANNELS,
  DEFAULT_COMMUNITY_GUIDELINES,
  COMMUNITY_ACHIEVEMENTS,
  formatRoleLabel,
  getRoleBadgeClass,
  formatRelativeTime,
  isFutureTimestamp,
} from '../lib/community';
import { ConfirmModal } from '../components/ConfirmModal';
import { GoogleSignInButton } from '../components/GoogleSignInButton';

type CommunityView =
  | 'overview'
  | 'channel'
  | 'announcements'
  | 'polls'
  | 'events'
  | 'suggestions'
  | 'members'
  | 'notifications'
  | 'guidelines';

const DEFAULT_PRIVATE_STATE: CommunityMemberPrivateState = {
  blockedUserIds: [],
  readChannelMap: {},
  readAnnouncementIds: [],
  notifyReplies: true,
  notifyReactions: true,
  notifyAnnouncements: true,
  notifyEvents: true,
  notifyPolls: true,
  notifyModeration: true,
};

const REPORT_REASONS = [
  'Spam or unwanted promotion',
  'Harassment or hate speech',
  'Privacy violation or doxxing',
  'Scam, phishing, or unsafe link',
  'Off-topic or disruptive content',
  'Impersonation',
  'Other',
];

function isSafeDisplayUrl(url?: string): boolean {
  if (!url) return false;
  return url.startsWith('https://') || url.startsWith('http://') || url.startsWith('/');
}

interface CommunityPageProps {
  channelSlug?: string;
}

export function CommunityPage({ channelSlug }: CommunityPageProps) {
  const {
    user,
    profile,
    authReady,
    staffRole,
    isOwner,
    isAdmin,
    isEditor,
    isModerator,
    isStaff,
    signInGoogle,
    navigate,
  } = useApp();

  const [view, setView] = useState<CommunityView>(channelSlug ? 'channel' : 'overview');
  const [selectedSlug, setSelectedSlug] = useState<string>(channelSlug || '');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Core data (100% real Firestore subscriptions)
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [settings, setSettings] = useState<CommunitySettings>({});
  const [announcements, setAnnouncements] = useState<CommunityAnnouncement[]>([]);
  const [polls, setPolls] = useState<CommunityPoll[]>([]);
  const [pollVotesMap, setPollVotesMap] = useState<Record<string, CommunityPollVote[]>>({});
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [myEventRegs, setMyEventRegs] = useState<Record<string, CommunityEventRegistration | null>>({});
  const [suggestions, setSuggestions] = useState<CommunitySuggestion[]>([]);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [myMember, setMyMember] = useState<CommunityMember | null>(null);
  const [privateState, setPrivateState] = useState<CommunityMemberPrivateState>(DEFAULT_PRIVATE_STATE);
  const [notifications, setNotifications] = useState<CommunityNotification[]>([]);

  // Recent discussions for Overview
  const [recentDiscussions, setRecentDiscussions] = useState<
    Array<CommunityMessage & { channelSlug: string }>
  >([]);

  // Active channel chat state
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(35);
  const [channelSearch, setChannelSearch] = useState('');
  const [showPinnedPanel, setShowPinnedPanel] = useState(false);
  const [showBlockedId, setShowBlockedId] = useState<Record<string, boolean>>({});
  const chatEndRef = useRef<HTMLDivElement>(null);
  const prevMsgCountRef = useRef(0);

  // Composer state
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<CommunityMessage | null>(null);
  const [attachment, setAttachment] = useState<{ url: string; name: string } | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Global search & filters
  const [globalSearch, setGlobalSearch] = useState('');
  const [announcementCategory, setAnnouncementCategory] = useState('All');
  const [suggestionFilter, setSuggestionFilter] = useState<'all' | 'suggestion' | 'qa'>('all');
  const [memberSearch, setMemberSearch] = useState('');

  // Suggestion composer
  const [sugType, setSugType] = useState<'suggestion' | 'qa'>('suggestion');
  const [sugTitle, setSugTitle] = useState('');
  const [sugBody, setSugBody] = useState('');
  const [sugSubmitting, setSugSubmitting] = useState(false);

  // Mod response editor
  const [modEditingSugId, setModEditingSugId] = useState<string | null>(null);
  const [modSugStatus, setModSugStatus] = useState<CommunitySuggestion['status']>('answered');
  const [modSugResponse, setModSugResponse] = useState('');

  // Modals & notices
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [profileModalMember, setProfileModalMember] = useState<CommunityMember | null>(null);
  const [editingBio, setEditingBio] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'message' | 'user';
    targetId: string;
    channelId?: string;
    targetAuthorUid?: string;
    targetSnippet?: string;
    label: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<CommunityMessage | null>(null);
  const [initializingChannels, setInitializingChannels] = useState(false);

  // Deduplicate member profile upsert per session
  const memberSyncedRef = useRef<string | null>(null);

  // Sync route param into state
  useEffect(() => {
    if (channelSlug) {
      setSelectedSlug(channelSlug);
      setView('channel');
      setPageSize(35);
      setChannelSearch('');
      setShowPinnedPanel(false);
    }
  }, [channelSlug]);

  const activeChannel = useMemo(() => {
    if (!selectedSlug) return null;
    return channels.find((c) => c.slug === selectedSlug || c.id === selectedSlug) || null;
  }, [channels, selectedSlug]);

  const flashNotice = useCallback((msg: string) => {
    setActionError(null);
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 4000);
  }, []);

  const flashError = useCallback((msg: string) => {
    setNotice(null);
    setActionError(msg);
  }, []);

  // Upsert public communityMembers/{uid} (NO email exposed)
  useEffect(() => {
    if (!authReady || !user) {
      setMyMember(null);
      setPrivateState(DEFAULT_PRIVATE_STATE);
      memberSyncedRef.current = null;
      return;
    }
    const syncKey = `${user.uid}:${staffRole || 'none'}:${isOwner ? '1' : '0'}`;
    if (memberSyncedRef.current === syncKey) return;
    memberSyncedRef.current = syncKey;

    const runSync = async () => {
      try {
        const memRef = doc(db, 'communityMembers', user.uid);
        const snap = await getDoc(memRef);
        const displayName = (profile?.displayName || user.displayName || 'PRIME Member').slice(0, 80);
        const photoURL = isSafeDisplayUrl(profile?.photoURL || user.photoURL || '')
          ? (profile?.photoURL || user.photoURL || '')
          : '';
        // Match firestore.rules create constraint strictly
        const allowedCreateRole = isOwner
          ? 'owner'
          : isAdmin
            ? 'admin'
            : staffRole === 'moderator'
              ? 'moderator'
              : staffRole === 'editor'
                ? 'editor'
                : 'member';

        if (!snap.exists()) {
          await setDoc(memRef, {
            uid: user.uid,
            displayName,
            photoURL,
            role: allowedCreateRole,
            bio: (profile?.bio || '').slice(0, 400),
            verifiedMember: isStaff,
            mutedUntil: null,
            suspendedUntil: null,
            achievements: isStaff ? ['founding_member', 'staff_member'] : ['founding_member'],
            messageCount: 0,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          const existingData = snap.data() as CommunityMember;
          // Keep displayName/photoURL fresh without touching privileged fields
          if (existingData.displayName !== displayName || (existingData.photoURL || '') !== photoURL) {
            await updateDoc(memRef, {
              displayName,
              photoURL,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // Non-fatal: reading public community still works
      }
    };
    void runSync();
  }, [authReady, user, profile, staffRole, isOwner, isAdmin, isStaff]);

  // Listen to own public member record & private state
  useEffect(() => {
    if (!authReady || !user) return;
    const unsubMember = onSnapshot(
      doc(db, 'communityMembers', user.uid),
      (snap) => {
        if (snap.exists()) {
          setMyMember({ ...(snap.data() as CommunityMember), uid: snap.id });
        }
      },
      () => {}
    );
    const unsubPrivate = onSnapshot(
      doc(db, 'communityMembers', user.uid, 'state', 'private'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as Partial<CommunityMemberPrivateState>;
          setPrivateState({
            blockedUserIds: Array.isArray(d.blockedUserIds) ? d.blockedUserIds : [],
            readChannelMap: d.readChannelMap && typeof d.readChannelMap === 'object' ? d.readChannelMap : {},
            readAnnouncementIds: Array.isArray(d.readAnnouncementIds) ? d.readAnnouncementIds : [],
            notifyReplies: d.notifyReplies !== false,
            notifyReactions: d.notifyReactions !== false,
            notifyAnnouncements: d.notifyAnnouncements !== false,
            notifyEvents: d.notifyEvents !== false,
            notifyPolls: d.notifyPolls !== false,
            notifyModeration: d.notifyModeration !== false,
          });
        } else {
          setPrivateState(DEFAULT_PRIVATE_STATE);
        }
      },
      () => {}
    );
    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'communityNotifications'),
        where('userId', '==', user.uid),
        limit(50)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityNotification, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setNotifications(list);
      },
      () => {}
    );
    return () => {
      unsubMember();
      unsubPrivate();
      unsubNotifs();
    };
  }, [authReady, user]);

  // Subscribe to core public community collections
  useEffect(() => {
    setChannelsLoading(true);
    const unsubChannels = onSnapshot(
      query(collection(db, 'communityChannels'), orderBy('order', 'asc'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CommunityChannel, 'id'>),
        }));
        setChannels(list);
        setChannelsLoading(false);
        setChannelsError(null);
      },
      (err) => {
        setChannelsLoading(false);
        setChannelsError(err.message || 'Unable to load community channels.');
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'communitySettings', 'config'),
      (snap) => {
        if (snap.exists()) setSettings(snap.data() as CommunitySettings);
      },
      () => {}
    );

    const unsubAnnouncements = onSnapshot(
      query(collection(db, 'communityAnnouncements'), orderBy('createdAt', 'desc'), limit(30)),
      (snap) => {
        setAnnouncements(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityAnnouncement, 'id'>) }))
        );
      },
      () => {}
    );

    const unsubPolls = onSnapshot(
      query(collection(db, 'communityPolls'), orderBy('createdAt', 'desc'), limit(25)),
      (snap) => {
        setPolls(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPoll, 'id'>) })));
      },
      () => {}
    );

    const unsubEvents = onSnapshot(
      query(collection(db, 'communityEvents'), orderBy('createdAt', 'desc'), limit(25)),
      (snap) => {
        setEvents(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityEvent, 'id'>) })));
      },
      () => {}
    );

    const unsubSuggestions = onSnapshot(
      query(collection(db, 'communitySuggestions'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setSuggestions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunitySuggestion, 'id'>) }))
        );
      },
      () => {}
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'communityMembers'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as CommunityMember), uid: d.id }))
          .sort((a, b) => (b.messageCount || 0) - (a.messageCount || 0));
        setMembers(list);
      },
      () => {}
    );

    return () => {
      unsubChannels();
      unsubSettings();
      unsubAnnouncements();
      unsubPolls();
      unsubEvents();
      unsubSuggestions();
      unsubMembers();
    };
  }, []);

  // Load real-time poll votes for visible polls
  useEffect(() => {
    if (polls.length === 0) return;
    const unsubs = polls.slice(0, 12).map((poll) =>
      onSnapshot(
        query(collection(db, 'communityPolls', poll.id, 'votes'), limit(300)),
        (snap) => {
          setPollVotesMap((prev) => ({
            ...prev,
            [poll.id]: snap.docs.map((d) => d.data() as CommunityPollVote),
          }));
        },
        () => {}
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [polls]);

  // Load current user's own RSVP status per event (never listing other users' registrations)
  useEffect(() => {
    if (!user || events.length === 0) {
      setMyEventRegs({});
      return;
    }
    const unsubs = events.slice(0, 15).map((ev) =>
      onSnapshot(
        doc(db, 'communityEvents', ev.id, 'registrations', user.uid),
        (snap) => {
          setMyEventRegs((prev) => ({
            ...prev,
            [ev.id]: snap.exists() ? (snap.data() as CommunityEventRegistration) : null,
          }));
        },
        () => {}
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [user, events]);

  // Fetch recent discussions for overview (lightweight one-shot reads from top active public channels)
  useEffect(() => {
    if (view !== 'overview' || channels.length === 0) return;
    const readable = channels
      .filter((c) => c.visibility === 'public' || Boolean(user))
      .sort((a, b) => (b.messageCount || 0) - (a.messageCount || 0))
      .slice(0, 3);
    if (readable.length === 0) return;

    let cancelled = false;
    const loadRecent = async () => {
      const results = await Promise.allSettled(
        readable.map((ch) =>
          getDocs(
            query(
              collection(db, 'communityChannels', ch.id, 'messages'),
              orderBy('createdAt', 'desc'),
              limit(4)
            )
          ).then((snap) =>
            snap.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<CommunityMessage, 'id'>),
                channelSlug: ch.slug,
              }))
              .filter((m) => !m.deleted)
          )
        )
      );
      if (cancelled) return;
      const merged: Array<CommunityMessage & { channelSlug: string }> = [];
      for (const r of results) {
        if (r.status === 'fulfilled') merged.push(...r.value);
      }
      merged.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setRecentDiscussions(merged.slice(0, 8));
    };
    void loadRecent();
    return () => {
      cancelled = true;
    };
  }, [view, channels, user]);

  // Persist private state helper
  const savePrivateState = useCallback(
    async (patch: Partial<CommunityMemberPrivateState>) => {
      if (!user) return;
      const next: CommunityMemberPrivateState = {
        ...privateState,
        ...patch,
      };
      setPrivateState(next);
      try {
        await setDoc(
          doc(db, 'communityMembers', user.uid, 'state', 'private'),
          {
            ...next,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch {
        // ignore write failure if offline
      }
    },
    [user, privateState]
  );

  // Subscribe to active channel messages (real-time onSnapshot)
  useEffect(() => {
    if (view !== 'channel' || !activeChannel) {
      setMessages([]);
      setMessagesError(null);
      return;
    }
    if (activeChannel.visibility === 'members' && !user) {
      setMessages([]);
      setMessagesLoading(false);
      setMessagesError('Sign in to view messages in this members-only channel.');
      return;
    }

    setMessagesLoading(true);
    setMessagesError(null);
    const q = query(
      collection(db, 'communityChannels', activeChannel.id, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(pageSize)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityMessage, 'id'>) }))
          .reverse();
        setMessages(list);
        setMessagesLoading(false);
        setMessagesError(null);

        if (list.length > prevMsgCountRef.current && pageSize <= 35) {
          chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
        prevMsgCountRef.current = list.length;

        // Mark channel read in private state when messageCount changes
        if (user && (privateState.readChannelMap[activeChannel.id] || 0) < (activeChannel.messageCount || 0)) {
          void setDoc(
            doc(db, 'communityMembers', user.uid, 'state', 'private'),
            {
              readChannelMap: {
                ...privateState.readChannelMap,
                [activeChannel.id]: activeChannel.messageCount || 0,
              },
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch(() => {});
        }
      },
      (err) => {
        setMessagesLoading(false);
        setMessagesError(err.message || 'Could not load channel messages.');
      }
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, activeChannel?.id, activeChannel?.visibility, user?.uid, pageSize]);

  // Derived permission checks for posting
  const isMuted = isFutureTimestamp(myMember?.mutedUntil);
  const isSuspended = isFutureTimestamp(myMember?.suspendedUntil);
  const isVerifiedCommunity = isStaff || Boolean(myMember?.verifiedMember);

  const postingGate = useMemo<{ allowed: boolean; reason?: string }>(() => {
    if (!user) return { allowed: false, reason: 'Sign in with your Google account to participate in chat.' };
    if (!isStaff && isSuspended) {
      return {
        allowed: false,
        reason: `Your account is temporarily suspended until ${formatTimestamp(myMember?.suspendedUntil)}.`,
      };
    }
    if (!isStaff && isMuted) {
      return {
        allowed: false,
        reason: `Your account is muted until ${formatTimestamp(myMember?.mutedUntil)}.`,
      };
    }
    if (!activeChannel) return { allowed: false, reason: 'Select a channel to post.' };
    if (activeChannel.postingPolicy === 'staff' && !isEditor) {
      return { allowed: false, reason: 'Only Owner, Admin, and Editor staff can post in this official channel.' };
    }
    if (activeChannel.postingPolicy === 'verified' && !isVerifiedCommunity) {
      return { allowed: false, reason: 'Only verified members and PRIME staff can post in this channel.' };
    }
    return { allowed: true };
  }, [user, isStaff, isSuspended, isMuted, myMember, activeChannel, isEditor, isVerifiedCommunity]);

  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const getChannelUnread = useCallback(
    (ch: CommunityChannel): number => {
      if (!user) return 0;
      const seen = privateState.readChannelMap[ch.id] || 0;
      return Math.max(0, (ch.messageCount || 0) - seen);
    },
    [user, privateState.readChannelMap]
  );

  const openChannel = (slug: string) => {
    setSelectedSlug(slug);
    setView('channel');
    setPageSize(35);
    setChannelSearch('');
    setShowPinnedPanel(false);
    setReplyTo(null);
    setEditingMessageId(null);
    setMobileDrawerOpen(false);
    navigate(`/community/${slug}`);
  };

  const openSection = (nextView: CommunityView) => {
    setView(nextView);
    setMobileDrawerOpen(false);
    if (channelSlug) navigate('/community');
  };

  // Owner/Admin helper to initialize the 12 default channels directly
  const handleInitDefaultChannels = async () => {
    if (!isAdmin) return;
    setInitializingChannels(true);
    try {
      const batch = writeBatch(db);
      for (const ch of DEFAULT_COMMUNITY_CHANNELS) {
        const ref = doc(db, 'communityChannels', ch.slug);
        batch.set(
          ref,
          {
            slug: ch.slug,
            name: ch.name,
            description: ch.description,
            category: ch.category,
            order: ch.order,
            visibility: ch.visibility,
            postingPolicy: ch.postingPolicy,
            isDefault: true,
            messageCount: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      await batch.commit();
      flashNotice('Initialized all 12 default PRIME COMMUNITY channels.');
    } catch (err) {
      flashError(err instanceof Error ? err.message : 'Failed to initialize channels.');
    } finally {
      setInitializingChannels(false);
    }
  };

  // Upload validated image attachment via Express backend
  const handleSelectImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    if (file.size > 2 * 1024 * 1024) {
      flashError('Images must be 2 MB or smaller.');
      return;
    }
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      flashError('Allowed image formats: PNG, JPEG, WebP, or GIF.');
      return;
    }
    setUploadingImage(true);
    setActionError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const token = await user.getIdToken();
      const res = await fetch('/api/community/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          dataBase64: base64,
        }),
      });
      const payload = (await res.json()) as { url?: string; name?: string; error?: string };
      if (!res.ok || !payload.url) {
        throw new Error(payload.error || 'Image upload failed.');
      }
      setAttachment({ url: payload.url, name: payload.name || file.name });
    } catch (err) {
      flashError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  };

  // Send real-time message with server-side rate-limit / anti-spam check
  const handleSendMessage = async () => {
    if (!user || !activeChannel || !postingGate.allowed) return;
    const trimmed = draft.trim();
    if (!trimmed && !attachment) return;
    if (trimmed.length > 2000) {
      flashError('Messages must be 2,000 characters or fewer.');
      return;
    }
    setSendingMessage(true);
    setActionError(null);
    try {
      const token = await user.getIdToken();
      const checkRes = await fetch('/api/community/check-message', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          channelId: activeChannel.id,
          content: trimmed,
          slowModeSeconds: settings.slowModeSeconds || 0,
        }),
      });
      if (!checkRes.ok) {
        const checkErr = (await checkRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(checkErr.error || 'Message blocked by anti-spam check.');
      }

      const authorName = (myMember?.displayName || profile?.displayName || user.displayName || 'PRIME Member').slice(0, 80);
      const authorRole = myMember?.role || (isOwner ? 'owner' : isAdmin ? 'admin' : staffRole || 'member');
      const payload: Record<string, unknown> = {
        channelId: activeChannel.id,
        authorUid: user.uid,
        authorName,
        authorPhoto: isSafeDisplayUrl(myMember?.photoURL || profile?.photoURL || user.photoURL || '')
          ? (myMember?.photoURL || profile?.photoURL || user.photoURL || '')
          : '',
        authorRole,
        authorBadge: myMember?.badge || '',
        content: trimmed,
        reactions: {},
        pinned: false,
        deleted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (attachment) {
        payload.attachmentUrl = attachment.url;
        payload.attachmentName = attachment.name.slice(0, 160);
      }
      if (replyTo) {
        payload.replyToId = replyTo.id;
        payload.replyToAuthor = replyTo.authorName.slice(0, 80);
        payload.replyToSnippet = (replyTo.content || '[Attachment]').slice(0, 160);
      }

      await addDoc(collection(db, 'communityChannels', activeChannel.id, 'messages'), payload);

      // Update author messageCount (non-blocking)
      void updateDoc(doc(db, 'communityMembers', user.uid), {
        messageCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});

      // Notify replied user if different person
      if (replyTo && replyTo.authorUid !== user.uid) {
        void addDoc(collection(db, 'communityNotifications'), {
          userId: replyTo.authorUid,
          actorUid: user.uid,
          type: 'reply',
          title: `${authorName} replied in #${activeChannel.slug}`,
          message: trimmed.slice(0, 180) || 'Sent an attachment.',
          linkChannel: activeChannel.slug,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      setDraft('');
      setAttachment(null);
      setReplyTo(null);
    } catch (err) {
      flashError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSendingMessage(false);
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  };

  // Toggle reaction emoji
  const handleToggleReaction = async (msg: CommunityMessage, emoji: string) => {
    if (!user || !activeChannel || msg.deleted) return;
    const current = { ...(msg.reactions || {}) };
    const list = new Set(Array.isArray(current[emoji]) ? current[emoji] : []);
    const adding = !list.has(user.uid);
    if (adding) list.add(user.uid);
    else list.delete(user.uid);
    if (list.size === 0) delete current[emoji];
    else current[emoji] = Array.from(list);

    try {
      await updateDoc(doc(db, 'communityChannels', activeChannel.id, 'messages', msg.id), {
        reactions: current,
        updatedAt: serverTimestamp(),
      });
      if (adding && msg.authorUid !== user.uid) {
        void addDoc(collection(db, 'communityNotifications'), {
          userId: msg.authorUid,
          actorUid: user.uid,
          type: 'reaction',
          title: `${myMember?.displayName || user.displayName || 'Member'} reacted ${emoji}`,
          message: (msg.content || 'Attachment').slice(0, 140),
          linkChannel: activeChannel.slug,
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
    } catch {
      flashError('Could not update reaction.');
    }
  };

  // Edit own message
  const handleSaveEdit = async (msg: CommunityMessage) => {
    if (!user || !activeChannel) return;
    const nextText = editingText.trim();
    if (!nextText || nextText.length > 2000) return;
    try {
      await updateDoc(doc(db, 'communityChannels', activeChannel.id, 'messages', msg.id), {
        content: nextText,
        editedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setEditingMessageId(null);
      setEditingText('');
    } catch {
      flashError('Could not edit message.');
    }
  };

  // Soft-delete message (author or moderator)
  const handleConfirmDeleteMessage = async () => {
    if (!user || !activeChannel || !deleteTarget) return;
    try {
      const removedByMod = deleteTarget.authorUid !== user.uid && isModerator;
      await updateDoc(doc(db, 'communityChannels', activeChannel.id, 'messages', deleteTarget.id), {
        deleted: true,
        content: removedByMod ? '[Removed by moderator]' : '[Message deleted]',
        attachmentUrl: '',
        updatedAt: serverTimestamp(),
      });
      if (removedByMod) {
        await addDoc(collection(db, 'communityModLogs'), {
          actorUid: user.uid,
          actorName: myMember?.displayName || user.displayName || 'Moderator',
          action: 'remove_message',
          targetUid: deleteTarget.authorUid,
          targetId: deleteTarget.id,
          reason: `Removed from #${activeChannel.slug}`,
          createdAt: serverTimestamp(),
        });
      }
      setDeleteTarget(null);
      flashNotice('Message removed.');
    } catch {
      flashError('Could not remove message.');
      setDeleteTarget(null);
    }
  };

  // Moderator pin/unpin
  const handleTogglePin = async (msg: CommunityMessage) => {
    if (!isModerator || !activeChannel || !user) return;
    try {
      await updateDoc(doc(db, 'communityChannels', activeChannel.id, 'messages', msg.id), {
        pinned: !msg.pinned,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'communityModLogs'), {
        actorUid: user.uid,
        actorName: myMember?.displayName || user.displayName || 'Moderator',
        action: msg.pinned ? 'unpin_message' : 'pin_message',
        targetId: msg.id,
        reason: `Channel #${activeChannel.slug}`,
        createdAt: serverTimestamp(),
      });
      flashNotice(msg.pinned ? 'Message unpinned.' : 'Message pinned.');
    } catch {
      flashError('Could not update pin state.');
    }
  };

  // Moderator quick mute 24h
  const handleQuickMute = async (targetUid: string, targetName: string) => {
    if (!isModerator || !user) return;
    try {
      const until = Timestamp.fromDate(new Date(Date.now() + 24 * 60 * 60 * 1000));
      await updateDoc(doc(db, 'communityMembers', targetUid), {
        mutedUntil: until,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'communityModLogs'), {
        actorUid: user.uid,
        actorName: myMember?.displayName || user.displayName || 'Moderator',
        action: 'mute_member',
        targetUid,
        reason: `24h mute issued to ${targetName}`,
        durationHours: 24,
        createdAt: serverTimestamp(),
      });
      flashNotice(`Muted ${targetName} for 24 hours.`);
    } catch {
      flashError('Could not mute member.');
    }
  };

  // Submit report
  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !reportTarget) return;
    try {
      await addDoc(collection(db, 'communityReports'), {
        targetType: reportTarget.targetType,
        targetId: reportTarget.targetId,
        channelId: reportTarget.channelId || '',
        targetAuthorUid: reportTarget.targetAuthorUid || '',
        targetSnippet: (reportTarget.targetSnippet || '').slice(0, 200),
        reason: reportReason,
        details: reportDetails.trim().slice(0, 1000),
        reporterUid: user.uid,
        reporterName: myMember?.displayName || user.displayName || 'Member',
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReportTarget(null);
      setReportDetails('');
      flashNotice('Report submitted to the moderation queue.');
    } catch {
      flashError('Unable to submit report right now.');
    }
  };

  // Block / Unblock user (stored privately)
  const handleToggleBlock = async (targetUid: string) => {
    if (!user) {
      flashError('Sign in to manage blocked users.');
      return;
    }
    const set = new Set(privateState.blockedUserIds);
    const blocking = !set.has(targetUid);
    if (blocking) set.add(targetUid);
    else set.delete(targetUid);
    await savePrivateState({ blockedUserIds: Array.from(set) });
    flashNotice(blocking ? 'User hidden from your feed.' : 'User unblocked.');
  };

  // Vote in poll
  const handleVote = async (poll: CommunityPoll, optionId: string) => {
    if (!user) {
      flashError('Sign in to vote in community polls.');
      return;
    }
    if (poll.status !== 'open') return;
    try {
      await setDoc(doc(db, 'communityPolls', poll.id, 'votes', user.uid), {
        userId: user.uid,
        optionId,
        createdAt: serverTimestamp(),
      });
      flashNotice('Your vote has been recorded.');
    } catch {
      flashError('Could not submit vote. Check if your account is restricted.');
    }
  };

  // Event RSVP register / withdraw
  const handleToggleEventRsvp = async (ev: CommunityEvent) => {
    if (!user) {
      flashError('Sign in to register for community events.');
      return;
    }
    const current = myEventRegs[ev.id];
    const nextStatus: 'registered' | 'cancelled' =
      current?.status === 'registered' ? 'cancelled' : 'registered';
    try {
      await setDoc(doc(db, 'communityEvents', ev.id, 'registrations', user.uid), {
        userId: user.uid,
        displayName: (myMember?.displayName || profile?.displayName || user.displayName || 'Member').slice(0, 80),
        status: nextStatus,
        createdAt: serverTimestamp(),
      });
      flashNotice(nextStatus === 'registered' ? `Registered for ${ev.title}.` : `Registration cancelled for ${ev.title}.`);
    } catch {
      flashError('Unable to update event registration.');
    }
  };

  // Submit Suggestion / Q&A
  const handleCreateSuggestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      flashError('Sign in to submit a suggestion or question.');
      return;
    }
    const t = sugTitle.trim();
    const b = sugBody.trim();
    if (t.length < 3 || b.length < 5) return;
    setSugSubmitting(true);
    try {
      await addDoc(collection(db, 'communitySuggestions'), {
        type: sugType,
        title: t.slice(0, 160),
        body: b.slice(0, 3000),
        authorUid: user.uid,
        authorName: (myMember?.displayName || profile?.displayName || user.displayName || 'Member').slice(0, 80),
        status: 'open',
        staffResponse: '',
        upvoters: [user.uid],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSugTitle('');
      setSugBody('');
      flashNotice(sugType === 'qa' ? 'Question posted.' : 'Suggestion submitted.');
    } catch {
      flashError('Unable to submit entry. Check if your account is muted or suspended.');
    } finally {
      setSugSubmitting(false);
    }
  };

  // Toggle upvote on suggestion
  const handleToggleUpvote = async (item: CommunitySuggestion) => {
    if (!user) {
      flashError('Sign in to upvote suggestions.');
      return;
    }
    const set = new Set(Array.isArray(item.upvoters) ? item.upvoters : []);
    if (set.has(user.uid)) set.delete(user.uid);
    else set.add(user.uid);
    try {
      await updateDoc(doc(db, 'communitySuggestions', item.id), {
        upvoters: Array.from(set),
        updatedAt: serverTimestamp(),
      });
    } catch {
      flashError('Could not update upvote.');
    }
  };

  // Moderator update suggestion status/response
  const handleSaveModSuggestion = async (id: string) => {
    if (!isModerator) return;
    try {
      await updateDoc(doc(db, 'communitySuggestions', id), {
        status: modSugStatus,
        staffResponse: modSugResponse.trim().slice(0, 2000),
        updatedAt: serverTimestamp(),
      });
      setModEditingSugId(null);
      setModSugResponse('');
      flashNotice('Response saved.');
    } catch {
      flashError('Could not save moderator response.');
    }
  };

  // Toggle announcement read state
  const handleToggleAnnouncementRead = async (id: string) => {
    if (!user) return;
    const set = new Set(privateState.readAnnouncementIds);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    await savePrivateState({ readAnnouncementIds: Array.from(set) });
  };

  // Mark notification read
  const handleMarkNotifRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'communityNotifications', id), { read: true });
    } catch {
      // ignore
    }
  };

  const handleMarkAllNotifsRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    const batch = writeBatch(db);
    unread.slice(0, 50).forEach((n) => {
      batch.update(doc(db, 'communityNotifications', n.id), { read: true });
    });
    try {
      await batch.commit();
      flashNotice('All notifications marked as read.');
    } catch {
      // ignore
    }
  };

  // Save own bio in Member Profile modal
  const handleSaveOwnBio = async () => {
    if (!user || !profileModalMember || profileModalMember.uid !== user.uid) return;
    try {
      await updateDoc(doc(db, 'communityMembers', user.uid), {
        bio: bioDraft.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      setProfileModalMember({ ...profileModalMember, bio: bioDraft.trim().slice(0, 400) });
      setEditingBio(false);
      flashNotice('Profile bio updated.');
    } catch {
      flashError('Could not update bio.');
    }
  };

  // Filtered lists
  const visibleMessages = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    return messages.filter((m) => {
      if (!q) return true;
      return (
        m.content.toLowerCase().includes(q) ||
        m.authorName.toLowerCase().includes(q)
      );
    });
  }, [messages, channelSearch]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.pinned && !m.deleted),
    [messages]
  );

  const trendingChannels = useMemo(
    () => [...channels].sort((a, b) => (b.messageCount || 0) - (a.messageCount || 0)).slice(0, 5),
    [channels]
  );

  const announcementCategories = useMemo(() => {
    const set = new Set<string>(['All']);
    announcements.forEach((a) => {
      if (a.category) set.add(a.category);
    });
    return Array.from(set);
  }, [announcements]);

  const filteredAnnouncements = useMemo(
    () =>
      announcements.filter(
        (a) => announcementCategory === 'All' || a.category === announcementCategory
      ),
    [announcements, announcementCategory]
  );

  const filteredSuggestions = useMemo(
    () =>
      suggestions.filter(
        (s) => suggestionFilter === 'all' || s.type === suggestionFilter
      ),
    [suggestions, suggestionFilter]
  );

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members.filter(
      (m) =>
        !q ||
        m.displayName.toLowerCase().includes(q) ||
        (m.role || '').toLowerCase().includes(q) ||
        (m.bio || '').toLowerCase().includes(q)
    );
  }, [members, memberSearch]);

  const globalSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return null;
    return {
      channels: channels.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q)
      ),
      announcements: announcements.filter(
        (a) => a.title.toLowerCase().includes(q) || a.body.toLowerCase().includes(q)
      ),
      suggestions: suggestions.filter(
        (s) => s.title.toLowerCase().includes(q) || s.body.toLowerCase().includes(q)
      ),
      members: members.filter(
        (m) =>
          m.displayName.toLowerCase().includes(q) || (m.bio || '').toLowerCase().includes(q)
      ),
    };
  }, [globalSearch, channels, announcements, suggestions, members]);

  const groupedChannels = useMemo(() => {
    const map: Record<string, CommunityChannel[]> = {};
    for (const cat of COMMUNITY_CHANNEL_CATEGORIES) map[cat] = [];
    for (const ch of channels) {
      if (!map[ch.category]) map[ch.category] = [];
      map[ch.category].push(ch);
    }
    return map;
  }, [channels]);

  const inputCls =
    'w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2 text-sm text-white placeholder:text-[#71717A] outline-none';

  const navItems: Array<{ id: CommunityView; label: string; icon: typeof Home; badge?: number }> = [
    { id: 'overview', label: 'Dashboard', icon: Home },
    { id: 'announcements', label: 'Announcements', icon: Megaphone },
    { id: 'polls', label: 'Polls', icon: BarChart3 },
    { id: 'events', label: 'Events', icon: Calendar },
    { id: 'suggestions', label: 'Suggestions & Q&A', icon: Lightbulb },
    { id: 'members', label: 'Members', icon: Users },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifCount },
    { id: 'guidelines', label: 'Guidelines', icon: Shield },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-white/10">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF1E32]">
          PRIME ESPORT
        </p>
        <h2
          className="text-xl font-bold uppercase text-white tracking-wide"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          PRIME COMMUNITY
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-5">
        {/* Hub sections */}
        <div className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openSection(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FF1E32]/15 text-white border-s-2 border-[#FF1E32]'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.badge ? (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#FF1E32] text-white tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Channels by category */}
        <div className="space-y-4">
          <div className="flex items-center justify-between px-3">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-[#71717A]">
              Channels ({channels.length})
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="text-[10px] text-[#FF1E32] hover:underline cursor-pointer"
                title="Manage channels in Admin"
              >
                Manage
              </button>
            )}
          </div>

          {channelsLoading ? (
            <p className="px-3 text-xs text-[#71717A]">Loading channels...</p>
          ) : channels.length === 0 ? (
            <div className="px-3 space-y-2">
              <p className="text-xs text-[#71717A]">No channels created yet.</p>
              {isAdmin && (
                <button
                  type="button"
                  disabled={initializingChannels}
                  onClick={() => void handleInitDefaultChannels()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-[11px] font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {initializingChannels ? 'Initializing...' : 'Initialize 12 Channels'}
                </button>
              )}
            </div>
          ) : (
            Object.entries(groupedChannels).map(([category, list]) => {
              if (list.length === 0) return null;
              return (
                <div key={category} className="space-y-0.5">
                  <p className="px-3 text-[10px] font-semibold uppercase tracking-widest text-[#71717A] mb-1">
                    {category}
                  </p>
                  {list.map((ch) => {
                    const active = view === 'channel' && activeChannel?.id === ch.id;
                    const unread = getChannelUnread(ch);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => openChannel(ch.slug)}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#FF1E32]/15 text-white border-s-2 border-[#FF1E32]'
                            : unread > 0
                              ? 'text-white hover:bg-white/5'
                              : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <Hash className="w-3.5 h-3.5 shrink-0 text-[#71717A]" />
                          <span className="truncate">{ch.name}</span>
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
                          {(ch.postingPolicy === 'staff' || ch.visibility === 'members') && (
                            <Lock className="w-3 h-3 text-[#71717A]" />
                          )}
                          {unread > 0 && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[#FF1E32] text-white tabular-nums">
                              {unread > 99 ? '99+' : unread}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Footer user / staff shortcut */}
      <div className="p-3 border-t border-white/10 space-y-2">
        {user ? (
          <div className="flex items-center gap-2.5 px-2 py-1.5">
            {isSafeDisplayUrl(myMember?.photoURL || profile?.photoURL || user.photoURL || '') ? (
              <img
                src={myMember?.photoURL || profile?.photoURL || user.photoURL || ''}
                alt=""
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#111114] border border-white/15 flex items-center justify-center text-xs font-bold text-[#FF1E32] shrink-0">
                {(myMember?.displayName || profile?.displayName || user.displayName || 'M')[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-white truncate">
                {myMember?.displayName || profile?.displayName || user.displayName || 'Member'}
              </p>
              <p className="text-[10px] text-[#A1A1AA] truncate">
                {formatRoleLabel(myMember?.role || staffRole || 'member')}
              </p>
            </div>
          </div>
        ) : (
          <GoogleSignInButton
            onClick={() => void signInGoogle('auto').catch(() => {})}
            label="Sign in to Join"
            className="w-full justify-center"
          />
        )}
        {isStaff && (
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-[#A1A1AA] hover:text-white border border-white/15 hover:border-[#FF1E32] transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" /> Community Admin
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="bg-[#050505] text-white min-h-[calc(100vh-4rem)] flex flex-col">
      {/* Compact top utility bar */}
      <div className="border-b border-white/10 bg-[#0B0B0D]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden p-2 -ms-2 text-[#A1A1AA] hover:text-white cursor-pointer"
              aria-label="Open channels menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-white truncate">
              {view === 'channel' && activeChannel
                ? `#${activeChannel.name}`
                : navItems.find((i) => i.id === view)?.label || 'Community Dashboard'}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="relative hidden sm:block w-56 md:w-72">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (e.target.value.trim() && view !== 'overview') {
                    setView('overview');
                  }
                }}
                placeholder="Search channels, posts, members..."
                className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] ps-8 pe-3 py-1.5 text-xs text-white placeholder:text-[#71717A] outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => openSection('notifications')}
              className="relative p-2 text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
              aria-label="Community notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1 end-1 w-2 h-2 rounded-full bg-[#FF1E32]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => openSection('guidelines')}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:text-white border border-white/15 hover:border-white/30 cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" /> Guidelines
            </button>
          </div>
        </div>
      </div>

      {/* Notices */}
      {(notice || actionError || channelsError) && (
        <div className="mx-auto max-w-[1440px] w-full px-4 sm:px-6 pt-3">
          {notice && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 px-4 py-2 text-xs text-emerald-300 flex items-center justify-between gap-2">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {(actionError || channelsError) && (
            <div className="bg-[#FF1E32]/10 border border-[#FF1E32]/40 px-4 py-2 text-xs text-[#FF1E32] flex items-center justify-between gap-2">
              <span>{actionError || channelsError}</span>
              <button type="button" onClick={() => setActionError(null)} className="cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main layout */}
      <div className="mx-auto max-w-[1440px] w-full flex-1 flex min-w-0">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-64 xl:w-72 shrink-0 bg-[#0B0B0D] border-e border-white/10">
          {sidebarContent}
        </aside>

        {/* Mobile Channel Drawer */}
        {mobileDrawerOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-black/80 backdrop-blur-sm"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <div className="relative w-72 max-w-[85vw] bg-[#0B0B0D] border-e border-white/15 h-full z-10 flex flex-col">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="absolute top-3 end-3 p-1.5 text-[#A1A1AA] hover:text-white cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
              {sidebarContent}
            </div>
          </div>
        )}

        {/* Active Content Pane */}
        <section className="flex-1 min-w-0 flex flex-col">
          {/* ---------------- OVERVIEW DASHBOARD ---------------- */}
          {view === 'overview' && (
            <div className="p-4 sm:p-6 lg:p-8 space-y-8">
              {/* Mobile search */}
              <div className="relative sm:hidden">
                <Search className="w-3.5 h-3.5 text-[#71717A] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search community..."
                  className={inputCls + ' ps-8'}
                />
              </div>

              {/* Global Search Results */}
              {globalSearchResults ? (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-white">
                      Search Results for &ldquo;{globalSearch}&rdquo;
                    </h2>
                    <button
                      type="button"
                      onClick={() => setGlobalSearch('')}
                      className="text-xs text-[#FF1E32] hover:underline cursor-pointer"
                    >
                      Clear search
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-[#111114] border border-white/10 p-5 space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
                        Channels ({globalSearchResults.channels.length})
                      </h3>
                      {globalSearchResults.channels.length === 0 ? (
                        <p className="text-xs text-[#71717A]">No matching channels.</p>
                      ) : (
                        globalSearchResults.channels.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => openChannel(ch.slug)}
                            className="w-full text-start p-2.5 bg-[#050505] border border-white/10 hover:border-[#FF1E32] cursor-pointer"
                          >
                            <p className="text-sm font-medium text-white">#{ch.name}</p>
                            <p className="text-xs text-[#A1A1AA] line-clamp-1">{ch.description}</p>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="bg-[#111114] border border-white/10 p-5 space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
                        Announcements ({globalSearchResults.announcements.length})
                      </h3>
                      {globalSearchResults.announcements.length === 0 ? (
                        <p className="text-xs text-[#71717A]">No matching announcements.</p>
                      ) : (
                        globalSearchResults.announcements.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => openSection('announcements')}
                            className="w-full text-start p-2.5 bg-[#050505] border border-white/10 hover:border-[#FF1E32] cursor-pointer"
                          >
                            <p className="text-sm font-medium text-white">{a.title}</p>
                            <p className="text-xs text-[#A1A1AA] line-clamp-1">{a.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="bg-[#111114] border border-white/10 p-5 space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
                        Suggestions &amp; Q&amp;A ({globalSearchResults.suggestions.length})
                      </h3>
                      {globalSearchResults.suggestions.length === 0 ? (
                        <p className="text-xs text-[#71717A]">No matching entries.</p>
                      ) : (
                        globalSearchResults.suggestions.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => openSection('suggestions')}
                            className="w-full text-start p-2.5 bg-[#050505] border border-white/10 hover:border-[#FF1E32] cursor-pointer"
                          >
                            <p className="text-sm font-medium text-white">{s.title}</p>
                            <p className="text-xs text-[#A1A1AA] line-clamp-1">{s.body}</p>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="bg-[#111114] border border-white/10 p-5 space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
                        Members ({globalSearchResults.members.length})
                      </h3>
                      {globalSearchResults.members.length === 0 ? (
                        <p className="text-xs text-[#71717A]">No matching members.</p>
                      ) : (
                        globalSearchResults.members.map((m) => (
                          <button
                            key={m.uid}
                            type="button"
                            onClick={() => {
                              setProfileModalMember(m);
                              setEditingBio(false);
                            }}
                            className="w-full text-start p-2.5 bg-[#050505] border border-white/10 hover:border-[#FF1E32] flex items-center justify-between cursor-pointer"
                          >
                            <span className="text-sm text-white">{m.displayName}</span>
                            <span className={`px-2 py-0.5 text-[10px] border ${getRoleBadgeClass(m.role)}`}>
                              {formatRoleLabel(m.role)}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Welcome banner */}
                  <div className="bg-[#111114] border border-white/10 p-6 sm:p-8 chamfer-card relative overflow-hidden">
                    <div className="absolute inset-y-0 start-0 w-1 bg-[#FF1E32]" aria-hidden="true" />
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                      <div className="space-y-2 max-w-2xl">
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#FF1E32]">
                          Official Member Hub
                        </p>
                        <h1
                          className="text-3xl sm:text-4xl font-bold uppercase text-white leading-tight"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          {settings.welcomeHeading || 'Welcome to PRIME COMMUNITY'}
                        </h1>
                        <p className="text-sm text-[#A1A1AA] leading-relaxed">
                          {settings.welcomeMessage ||
                            'Connect directly with engineers, innovators, creators, and competitive players across PRIME ESPORT technology and esports channels.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-3 shrink-0">
                        {channels.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openChannel(channels[0].slug)}
                            className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
                          >
                            Open #{channels[0].name}
                          </button>
                        )}
                        {channels.length === 0 && isAdmin && (
                          <button
                            type="button"
                            disabled={initializingChannels}
                            onClick={() => void handleInitDefaultChannels()}
                            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
                          >
                            <Sparkles className="w-4 h-4" />
                            {initializingChannels ? 'Initializing...' : 'Initialize 12 Default Channels'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openSection('guidelines')}
                          className="px-4 py-2.5 border border-white/20 hover:border-white text-white text-xs font-medium cursor-pointer"
                        >
                          Community Guidelines
                        </button>
                      </div>
                    </div>

                    {/* Real Firestore record counts only */}
                    <div className="mt-6 pt-6 border-t border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-4">
                      <div>
                        <p className="text-xs text-[#A1A1AA]">Channels</p>
                        <p className="text-xl font-bold text-white tabular-nums">{channels.length}</p>
                      </div>
                      <div>
                        <p className="text-xs text-[#A1A1AA]">Registered Members</p>
                        <p className="text-xl font-bold text-white tabular-nums">{members.length}</p>
                      </div>
                      <div>
                        <p className="text-xs text-[#A1A1AA]">Announcements</p>
                        <p className="text-xl font-bold text-white tabular-nums">{announcements.length}</p>
                      </div>
                      <div>
                        <p className="text-xs text-[#A1A1AA]">Open Polls</p>
                        <p className="text-xl font-bold text-white tabular-nums">
                          {polls.filter((p) => p.status === 'open').length}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Featured Announcements */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-semibold uppercase tracking-wide text-white flex items-center gap-2">
                        <Megaphone className="w-4 h-4 text-[#FF1E32]" /> Featured Announcements
                      </h2>
                      <button
                        type="button"
                        onClick={() => openSection('announcements')}
                        className="text-xs text-[#FF1E32] hover:underline cursor-pointer"
                      >
                        View all
                      </button>
                    </div>
                    {announcements.length === 0 ? (
                      <div className="bg-[#111114] border border-white/10 p-5 text-sm text-[#A1A1AA]">
                        No official announcements published yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {announcements
                          .slice()
                          .sort((a, b) => Number(b.pinned) - Number(a.pinned))
                          .slice(0, 2)
                          .map((ann) => (
                            <article
                              key={ann.id}
                              className="bg-[#111114] border border-[#FF1E32]/40 p-5 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="px-2 py-0.5 bg-[#FF1E32]/20 text-[#FF1E32] font-semibold uppercase">
                                  {ann.category}
                                </span>
                                {ann.important && (
                                  <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 font-semibold uppercase">
                                    Important
                                  </span>
                                )}
                                {ann.pinned && <Pin className="w-3.5 h-3.5 text-[#FF1E32]" />}
                                <span className="text-[#71717A] ms-auto">
                                  {formatRelativeTime(ann.createdAt)}
                                </span>
                              </div>
                              <h3 className="text-base font-semibold text-white">{ann.title}</h3>
                              <p className="text-sm text-[#A1A1AA] line-clamp-3 whitespace-pre-wrap">
                                {ann.body}
                              </p>
                              <p className="text-xs text-[#71717A]">
                                Posted by {ann.authorName} ({formatRoleLabel(ann.authorRole)})
                              </p>
                            </article>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Two-column grid: Recent Discussions & Trending Channels */}
                  <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                    <div className="xl:col-span-2 bg-[#111114] border border-white/10 p-5 space-y-4">
                      <h2 className="text-base font-semibold uppercase tracking-wide text-white">
                        Recent Discussions
                      </h2>
                      {recentDiscussions.length === 0 ? (
                        <p className="text-sm text-[#A1A1AA]">
                          No channel messages yet. Open a channel to start the first real-time discussion.
                        </p>
                      ) : (
                        <div className="divide-y divide-white/10">
                          {recentDiscussions.map((msg) => (
                            <button
                              key={`${msg.channelId}-${msg.id}`}
                              type="button"
                              onClick={() => openChannel(msg.channelSlug)}
                              className="w-full py-3 text-start hover:bg-white/[0.02] transition-colors cursor-pointer"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                <div className="flex items-center gap-2 text-xs">
                                  <span className="font-semibold text-white">{msg.authorName}</span>
                                  <span className="text-[#FF1E32]">#{msg.channelSlug}</span>
                                </div>
                                <span className="text-[11px] text-[#71717A]">
                                  {formatRelativeTime(msg.createdAt)}
                                </span>
                              </div>
                              <p className="text-sm text-[#A1A1AA] line-clamp-2">
                                {msg.content || '[Image attachment]'}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-[#111114] border border-white/10 p-5 space-y-4">
                      <h2 className="text-base font-semibold uppercase tracking-wide text-white">
                        Trending Channels
                      </h2>
                      {trendingChannels.length === 0 ? (
                        <p className="text-sm text-[#A1A1AA]">No channels available yet.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {trendingChannels.map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              onClick={() => openChannel(ch.slug)}
                              className="w-full p-3 bg-[#050505] border border-white/10 hover:border-[#FF1E32] text-start transition-colors cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-medium text-white">#{ch.name}</span>
                                <span className="text-[11px] text-[#71717A] tabular-nums">
                                  {ch.messageCount || 0} msgs
                                </span>
                              </div>
                              <p className="text-xs text-[#A1A1AA] line-clamp-1 mt-1">
                                {ch.description}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Available Channels Directory */}
                  <div className="space-y-4">
                    <h2 className="text-base font-semibold uppercase tracking-wide text-white">
                      Available Channels
                    </h2>
                    {channels.length === 0 ? (
                      <div className="bg-[#111114] border border-white/10 p-6 text-sm text-[#A1A1AA] space-y-3">
                        <p>
                          No community channels have been initialized yet.
                          {isAdmin
                            ? ' Click "Initialize 12 Default Channels" above or manage channels in Community Admin.'
                            : ' Please check back once an administrator sets up the channels.'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {channels.map((ch) => (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => openChannel(ch.slug)}
                            className="bg-[#111114] border border-white/10 hover:border-[#FF1E32] p-4 text-start space-y-2 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white flex items-center gap-1.5">
                                <Hash className="w-4 h-4 text-[#FF1E32]" />
                                {ch.name}
                              </span>
                              <span className="text-[10px] uppercase tracking-wider text-[#71717A]">
                                {ch.category}
                              </span>
                            </div>
                            <p className="text-xs text-[#A1A1AA] line-clamp-2">{ch.description}</p>
                            <div className="flex items-center justify-between text-[11px] text-[#71717A] pt-1">
                              <span className="capitalize">
                                {ch.postingPolicy === 'staff'
                                  ? 'Staff only'
                                  : ch.postingPolicy === 'verified'
                                    ? 'Verified members'
                                    : 'Open posting'}
                              </span>
                              {getChannelUnread(ch) > 0 && (
                                <span className="text-[#FF1E32] font-semibold">
                                  {getChannelUnread(ch)} unread
                                </span>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Upcoming Events + Active Members */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-[#111114] border border-white/10 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-semibold uppercase tracking-wide text-white flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-[#FF1E32]" /> Community Events
                        </h2>
                        <button
                          type="button"
                          onClick={() => openSection('events')}
                          className="text-xs text-[#FF1E32] hover:underline cursor-pointer"
                        >
                          View all
                        </button>
                      </div>
                      {events.length === 0 ? (
                        <p className="text-sm text-[#A1A1AA]">No community events scheduled yet.</p>
                      ) : (
                        <div className="space-y-3">
                          {events.slice(0, 3).map((ev) => (
                            <div key={ev.id} className="p-3 bg-[#050505] border border-white/10 flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-white truncate">{ev.title}</p>
                                <p className="text-xs text-[#A1A1AA] mt-0.5">
                                  {ev.eventDate} · {ev.category}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleToggleEventRsvp(ev)}
                                className={`px-3 py-1 text-[11px] font-semibold border shrink-0 cursor-pointer ${
                                  myEventRegs[ev.id]?.status === 'registered'
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                    : 'border-white/20 hover:border-[#FF1E32] text-white'
                                }`}
                              >
                                {myEventRegs[ev.id]?.status === 'registered' ? 'Registered' : 'RSVP'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-[#111114] border border-white/10 p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h2 className="text-base font-semibold uppercase tracking-wide text-white flex items-center gap-2">
                          <Users className="w-4 h-4 text-[#FF1E32]" /> Active Members
                        </h2>
                        <button
                          type="button"
                          onClick={() => openSection('members')}
                          className="text-xs text-[#FF1E32] hover:underline cursor-pointer"
                        >
                          Directory
                        </button>
                      </div>
                      {members.length === 0 ? (
                        <p className="text-sm text-[#A1A1AA]">
                          Sign in to become a registered member of PRIME COMMUNITY.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2.5">
                          {members.slice(0, 10).map((m) => (
                            <button
                              key={m.uid}
                              type="button"
                              onClick={() => {
                                setProfileModalMember(m);
                                setEditingBio(false);
                              }}
                              className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#050505] border border-white/10 hover:border-[#FF1E32] text-xs cursor-pointer"
                            >
                              <span className="text-white font-medium">{m.displayName}</span>
                              {m.verifiedMember && (
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ---------------- REAL-TIME CHANNEL CHAT ---------------- */}
          {view === 'channel' && (
            <div className="flex-1 flex flex-col min-h-[calc(100vh-8rem)] max-h-[calc(100vh-7.5rem)]">
              {!activeChannel ? (
                <div className="p-8 text-center space-y-4">
                  <p className="text-sm text-[#A1A1AA]">
                    {channelsLoading
                      ? 'Loading channel...'
                      : channels.length === 0
                        ? 'No community channels have been initialized yet.'
                        : `Channel "${selectedSlug}" was not found.`}
                  </p>
                  {channels.length === 0 && isAdmin ? (
                    <button
                      type="button"
                      disabled={initializingChannels}
                      onClick={() => void handleInitDefaultChannels()}
                      className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
                    >
                      Initialize 12 Default Channels
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openSection('overview')}
                      className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
                    >
                      Back to Community Dashboard
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Channel Header */}
                  <div className="px-4 sm:px-6 py-3 bg-[#0B0B0D] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Hash className="w-4 h-4 text-[#FF1E32] shrink-0" />
                        <h1 className="text-base font-bold text-white truncate">
                          {activeChannel.name}
                        </h1>
                        <span className="hidden sm:inline text-[10px] uppercase tracking-wider px-2 py-0.5 border border-white/15 text-[#A1A1AA]">
                          {activeChannel.category}
                        </span>
                        {activeChannel.postingPolicy !== 'everyone' && (
                          <span className="text-[10px] uppercase px-2 py-0.5 bg-[#FF1E32]/15 text-[#FF1E32] border border-[#FF1E32]/30">
                            {activeChannel.postingPolicy === 'staff' ? 'Staff Only' : 'Verified Only'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#A1A1AA] truncate mt-0.5">
                        {activeChannel.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[#71717A] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          value={channelSearch}
                          onChange={(e) => setChannelSearch(e.target.value)}
                          placeholder="Search messages"
                          className="w-36 sm:w-48 bg-[#050505] border border-white/15 focus:border-[#FF1E32] ps-7 pe-2 py-1 text-xs text-white placeholder:text-[#71717A] outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPinnedPanel((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border transition-colors cursor-pointer ${
                          showPinnedPanel
                            ? 'bg-[#FF1E32]/15 border-[#FF1E32] text-white'
                            : 'border-white/15 text-[#A1A1AA] hover:text-white'
                        }`}
                        title="Pinned messages"
                      >
                        <Pin className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{pinnedMessages.length}</span>
                      </button>
                    </div>
                  </div>

                  {/* Pinned Messages Drawer */}
                  {showPinnedPanel && (
                    <div className="px-4 sm:px-6 py-3 bg-[#111114] border-b border-white/10 space-y-2 max-h-48 overflow-y-auto">
                      <p className="text-[11px] font-semibold uppercase tracking-widest text-[#FF1E32]">
                        Pinned Messages
                      </p>
                      {pinnedMessages.length === 0 ? (
                        <p className="text-xs text-[#A1A1AA]">No pinned messages in this channel.</p>
                      ) : (
                        pinnedMessages.map((pm) => (
                          <div key={pm.id} className="p-2.5 bg-[#050505] border border-white/10 text-xs">
                            <span className="font-semibold text-white">{pm.authorName}: </span>
                            <span className="text-[#A1A1AA]">{pm.content}</span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* Messages Feed */}
                  <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-3">
                    {messages.length >= pageSize && (
                      <div className="text-center pb-2">
                        <button
                          type="button"
                          onClick={() => setPageSize((s) => s + 30)}
                          className="px-4 py-1.5 text-xs text-[#A1A1AA] hover:text-white border border-white/15 hover:border-white/30 cursor-pointer"
                        >
                          Load Older Messages
                        </button>
                      </div>
                    )}

                    {messagesError ? (
                      <div className="bg-[#111114] border border-[#FF1E32]/40 p-5 text-center space-y-3">
                        <p className="text-sm text-[#FF1E32]">{messagesError}</p>
                        {!user && (
                          <GoogleSignInButton
                            onClick={() => void signInGoogle('auto').catch(() => {})}
                            className="mx-auto"
                          />
                        )}
                      </div>
                    ) : messagesLoading ? (
                      <p className="text-sm text-[#A1A1AA] text-center py-10">
                        Loading real-time channel messages...
                      </p>
                    ) : visibleMessages.length === 0 ? (
                      <div className="text-center py-16 space-y-2">
                        <Hash className="w-8 h-8 text-[#71717A] mx-auto" />
                        <p className="text-sm font-medium text-white">
                          {channelSearch
                            ? 'No messages match your search.'
                            : `Welcome to #${activeChannel.name}`}
                        </p>
                        <p className="text-xs text-[#A1A1AA]">
                          {channelSearch
                            ? 'Try another search keyword.'
                            : 'No messages yet. Start the conversation below.'}
                        </p>
                      </div>
                    ) : (
                      visibleMessages.map((msg) => {
                        const isBlocked = privateState.blockedUserIds.includes(msg.authorUid);
                        const isOwn = user?.uid === msg.authorUid;
                        const memberMatch = members.find((m) => m.uid === msg.authorUid);

                        if (isBlocked && !showBlockedId[msg.id]) {
                          return (
                            <div
                              key={msg.id}
                              className="px-3 py-2 bg-[#111114] border border-white/5 text-xs text-[#71717A] flex items-center justify-between"
                            >
                              <span>Message from a blocked user is hidden.</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setShowBlockedId((prev) => ({ ...prev, [msg.id]: true }))
                                }
                                className="text-[#A1A1AA] hover:text-white underline cursor-pointer"
                              >
                                Reveal
                              </button>
                            </div>
                          );
                        }

                        return (
                          <article
                            key={msg.id}
                            className={`group flex gap-3 p-2.5 transition-colors hover:bg-white/[0.025] ${
                              msg.pinned ? 'border-s-2 border-[#FF1E32] bg-[#FF1E32]/[0.03]' : ''
                            }`}
                          >
                            {/* Avatar */}
                            <button
                              type="button"
                              onClick={() => {
                                if (memberMatch) {
                                  setProfileModalMember(memberMatch);
                                  setEditingBio(false);
                                }
                              }}
                              className="shrink-0 cursor-pointer self-start"
                              aria-label={`View ${msg.authorName} profile`}
                            >
                              {isSafeDisplayUrl(memberMatch?.photoURL || msg.authorPhoto) ? (
                                <img
                                  src={memberMatch?.photoURL || msg.authorPhoto || ''}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  className="w-9 h-9 rounded-full object-cover border border-white/15"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-[#111114] border border-white/15 flex items-center justify-center text-xs font-bold text-[#FF1E32]">
                                  {(msg.authorName || '?')[0].toUpperCase()}
                                </div>
                              )}
                            </button>

                            <div className="min-w-0 flex-1 space-y-1">
                              {/* Reply snippet */}
                              {msg.replyToId && (
                                <div className="text-[11px] text-[#A1A1AA] flex items-center gap-1.5 border-s-2 border-white/20 ps-2">
                                  <Reply className="w-3 h-3 shrink-0" />
                                  <span className="font-semibold text-white/80">
                                    {msg.replyToAuthor}
                                  </span>
                                  <span className="truncate">{msg.replyToSnippet}</span>
                                </div>
                              )}

                              {/* Header line */}
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (memberMatch) {
                                      setProfileModalMember(memberMatch);
                                      setEditingBio(false);
                                    }
                                  }}
                                  className="text-sm font-semibold text-white hover:text-[#FF1E32] cursor-pointer"
                                >
                                  {msg.authorName}
                                </button>
                                <span
                                  className={`px-1.5 py-0.5 text-[10px] border leading-none ${getRoleBadgeClass(msg.authorRole)}`}
                                >
                                  {formatRoleLabel(msg.authorRole)}
                                </span>
                                {memberMatch?.verifiedMember && (
                                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                                )}
                                {msg.pinned && (
                                  <span className="text-[10px] text-[#FF1E32] flex items-center gap-0.5">
                                    <Pin className="w-3 h-3" /> Pinned
                                  </span>
                                )}
                                <span className="text-[11px] text-[#71717A]">
                                  {formatRelativeTime(msg.createdAt)}
                                </span>
                                {msg.editedAt && !msg.deleted && (
                                  <span className="text-[10px] text-[#71717A]">(edited)</span>
                                )}
                              </div>

                              {/* Content or inline edit */}
                              {editingMessageId === msg.id ? (
                                <div className="space-y-2 pt-1">
                                  <textarea
                                    rows={2}
                                    value={editingText}
                                    onChange={(e) => setEditingText(e.target.value)}
                                    className={inputCls}
                                  />
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveEdit(msg)}
                                      className="px-3 py-1 bg-[#FF1E32] text-white text-xs font-semibold cursor-pointer"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMessageId(null);
                                        setEditingText('');
                                      }}
                                      className="px-3 py-1 border border-white/15 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p
                                  className={`text-sm whitespace-pre-wrap break-words ${
                                    msg.deleted ? 'italic text-[#71717A]' : 'text-white/90'
                                  }`}
                                >
                                  {msg.content}
                                </p>
                              )}

                              {/* Validated Image Attachment */}
                              {!msg.deleted && isSafeDisplayUrl(msg.attachmentUrl) && (
                                <a
                                  href={msg.attachmentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-block mt-1 border border-white/15 hover:border-[#FF1E32] overflow-hidden"
                                >
                                  <img
                                    src={msg.attachmentUrl}
                                    alt={msg.attachmentName || 'Attachment'}
                                    className="max-h-64 max-w-full sm:max-w-sm object-contain bg-black"
                                  />
                                </a>
                              )}

                              {/* Reactions & Quick Actions */}
                              {!msg.deleted && (
                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                  {Object.entries(msg.reactions || {}).map(([emoji, uids]) => {
                                    if (!Array.isArray(uids) || uids.length === 0) return null;
                                    const active = Boolean(user && uids.includes(user.uid));
                                    return (
                                      <button
                                        key={emoji}
                                        type="button"
                                        onClick={() => void handleToggleReaction(msg, emoji)}
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs border transition-colors cursor-pointer ${
                                          active
                                            ? 'bg-[#FF1E32]/20 border-[#FF1E32] text-white'
                                            : 'bg-[#111114] border-white/15 text-[#A1A1AA] hover:text-white'
                                        }`}
                                      >
                                        <span>{emoji}</span>
                                        <span className="tabular-nums">{uids.length}</span>
                                      </button>
                                    );
                                  })}

                                  {user && (
                                    <div className="inline-flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity ms-1">
                                      {COMMUNITY_REACTIONS.slice(0, 3).map((em) => (
                                        <button
                                          key={em}
                                          type="button"
                                          onClick={() => void handleToggleReaction(msg, em)}
                                          className="px-1 text-xs hover:scale-110 transition-transform cursor-pointer"
                                          title={`React ${em}`}
                                        >
                                          {em}
                                        </button>
                                      ))}
                                      <button
                                        type="button"
                                        onClick={() => setReplyTo(msg)}
                                        className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                                        title="Reply"
                                      >
                                        <Reply className="w-3.5 h-3.5" />
                                      </button>
                                      {isOwn && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingMessageId(msg.id);
                                            setEditingText(msg.content);
                                          }}
                                          className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                                          title="Edit message"
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {(isOwn || isModerator) && (
                                        <button
                                          type="button"
                                          onClick={() => setDeleteTarget(msg)}
                                          className="p-1 text-[#A1A1AA] hover:text-[#FF1E32] cursor-pointer"
                                          title="Delete message"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {isModerator && (
                                        <button
                                          type="button"
                                          onClick={() => void handleTogglePin(msg)}
                                          className="p-1 text-[#A1A1AA] hover:text-[#FF1E32] cursor-pointer"
                                          title={msg.pinned ? 'Unpin' : 'Pin message'}
                                        >
                                          <Pin className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {isModerator && !isOwn && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleQuickMute(msg.authorUid, msg.authorName)
                                          }
                                          className="p-1 text-[#A1A1AA] hover:text-amber-300 cursor-pointer"
                                          title="Mute author for 24h"
                                        >
                                          <VolumeX className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {!isOwn && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setReportTarget({
                                              targetType: 'message',
                                              targetId: msg.id,
                                              channelId: activeChannel.id,
                                              targetAuthorUid: msg.authorUid,
                                              targetSnippet: msg.content,
                                              label: `Message by ${msg.authorName}`,
                                            })
                                          }
                                          className="p-1 text-[#A1A1AA] hover:text-[#FF1E32] cursor-pointer"
                                          title="Report message"
                                        >
                                          <Flag className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </article>
                        );
                      })
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Composer */}
                  <div className="p-3 sm:p-4 bg-[#0B0B0D] border-t border-white/10 space-y-2">
                    {!postingGate.allowed ? (
                      <div className="bg-[#111114] border border-white/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-[#A1A1AA] flex items-center gap-2">
                          <Lock className="w-4 h-4 text-[#FF1E32] shrink-0" />
                          {postingGate.reason}
                        </p>
                        {!user && (
                          <GoogleSignInButton
                            onClick={() => void signInGoogle('auto').catch(() => {})}
                            label="Sign In with Google"
                          />
                        )}
                      </div>
                    ) : (
                      <>
                        {replyTo && (
                          <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#111114] border border-white/10 text-xs">
                            <span className="truncate text-[#A1A1AA]">
                              Replying to <strong className="text-white">{replyTo.authorName}</strong>:{' '}
                              {replyTo.content.slice(0, 80)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setReplyTo(null)}
                              className="text-[#A1A1AA] hover:text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        {attachment && (
                          <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#111114] border border-white/15 text-xs">
                            <span className="truncate text-emerald-300">
                              Attached image: {attachment.name}
                            </span>
                            <button
                              type="button"
                              onClick={() => setAttachment(null)}
                              className="text-[#A1A1AA] hover:text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                        <div className="flex items-end gap-2">
                          {settings.allowAttachments !== false && (
                            <>
                              <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/gif"
                                onChange={(e) => void handleSelectImage(e)}
                                className="hidden"
                              />
                              <button
                                type="button"
                                disabled={uploadingImage}
                                onClick={() => fileInputRef.current?.click()}
                                className="p-2.5 bg-[#111114] border border-white/15 hover:border-[#FF1E32] text-[#A1A1AA] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                                title="Attach image (PNG/JPEG/WebP/GIF, max 2 MB)"
                              >
                                <Paperclip className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <textarea
                            rows={1}
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                            onKeyDown={handleComposerKeyDown}
                            placeholder={`Message #${activeChannel.name} (Enter to send, Shift+Enter for new line)`}
                            className="flex-1 bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2.5 text-sm text-white placeholder:text-[#71717A] outline-none resize-none max-h-32"
                          />
                          <button
                            type="button"
                            disabled={sendingMessage || uploadingImage || (!draft.trim() && !attachment)}
                            onClick={() => void handleSendMessage()}
                            className="px-4 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold inline-flex items-center gap-1.5 chamfer-sm cursor-pointer disabled:opacity-40"
                          >
                            <Send className="w-4 h-4" />
                            <span className="hidden sm:inline">Send</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ---------------- OFFICIAL ANNOUNCEMENTS ---------------- */}
          {view === 'announcements' && (
            <div className="p-4 sm:p-6 lg:p-8 space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1
                    className="text-3xl font-bold uppercase text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Official Announcements
                  </h1>
                  <p className="text-sm text-[#A1A1AA]">
                    Verified updates published by Owner, Admin, and Editor staff.
                  </p>
                </div>
                {isEditor && (
                  <button
                    type="button"
                    onClick={() => navigate('/admin')}
                    className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
                  >
                    Publish in Admin
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {announcementCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAnnouncementCategory(cat)}
                    className={`px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                      announcementCategory === cat
                        ? 'bg-[#FF1E32] border-[#FF1E32] text-white'
                        : 'bg-[#111114] border-white/15 text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredAnnouncements.length === 0 ? (
                <div className="bg-[#111114] border border-white/10 p-8 text-center text-sm text-[#A1A1AA]">
                  No announcements in this category yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredAnnouncements
                    .slice()
                    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
                    .map((ann) => {
                      const isRead = privateState.readAnnouncementIds.includes(ann.id);
                      return (
                        <article
                          key={ann.id}
                          className={`bg-[#111114] border p-6 space-y-3 ${
                            ann.important ? 'border-[#FF1E32]' : 'border-[#FF1E32]/35'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="px-2 py-0.5 bg-[#FF1E32]/20 text-[#FF1E32] font-semibold uppercase">
                              {ann.category}
                            </span>
                            {ann.important && (
                              <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 font-semibold uppercase inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" /> Important
                              </span>
                            )}
                            {ann.pinned && (
                              <span className="text-[#FF1E32] inline-flex items-center gap-1 font-medium">
                                <Pin className="w-3.5 h-3.5" /> Pinned
                              </span>
                            )}
                            <span className="text-[#71717A] ms-auto">
                              {formatTimestamp(ann.createdAt)}
                            </span>
                          </div>
                          <h2 className="text-xl font-bold text-white">{ann.title}</h2>
                          {isSafeDisplayUrl(ann.imageUrl) && (
                            <img
                              src={ann.imageUrl}
                              alt=""
                              className="w-full max-h-80 object-cover border border-white/10"
                            />
                          )}
                          <p className="text-sm text-white/85 whitespace-pre-wrap leading-relaxed">
                            {ann.body}
                          </p>
                          <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-[#A1A1AA]">
                              By {ann.authorName} · {formatRoleLabel(ann.authorRole)}
                            </span>
                            {user && (
                              <button
                                type="button"
                                onClick={() => void handleToggleAnnouncementRead(ann.id)}
                                className="inline-flex items-center gap-1 text-[#A1A1AA] hover:text-white cursor-pointer"
                              >
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 ${isRead ? 'text-emerald-400' : ''}`}
                                />
                                {isRead ? 'Read' : 'Mark as read'}
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- POLLS & VOTING ---------------- */}
          {view === 'polls' && (
            <div className="p-4 sm:p-6 lg:p-8 space-y-6">
              <div>
                <h1
                  className="text-3xl font-bold uppercase text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Community Polls
                </h1>
                <p className="text-sm text-[#A1A1AA]">
                  Live voting powered by Firestore. One vote per authenticated member.
                </p>
              </div>
              {polls.length === 0 ? (
                <div className="bg-[#111114] border border-white/10 p-8 text-center text-sm text-[#A1A1AA]">
                  No polls created yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {polls.map((poll) => {
                    const votes = pollVotesMap[poll.id] || [];
                    const total = votes.length;
                    const myVote = user ? votes.find((v) => v.userId === user.uid)?.optionId : null;
                    return (
                      <div key={poll.id} className="bg-[#111114] border border-white/10 p-5 space-y-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h2 className="text-base font-semibold text-white">{poll.question}</h2>
                            {poll.description && (
                              <p className="text-xs text-[#A1A1AA] mt-1">{poll.description}</p>
                            )}
                          </div>
                          <span
                            className={`px-2 py-0.5 text-[10px] uppercase font-semibold shrink-0 border ${
                              poll.status === 'open'
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-white/5 border-white/15 text-[#A1A1AA]'
                            }`}
                          >
                            {poll.status}
                          </span>
                        </div>

                        <div className="space-y-2.5">
                          {poll.options.map((opt) => {
                            const count = votes.filter((v) => v.optionId === opt.id).length;
                            const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                            const selected = myVote === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={poll.status !== 'open'}
                                onClick={() => void handleVote(poll, opt.id)}
                                className={`w-full text-start p-2.5 border relative overflow-hidden transition-colors cursor-pointer disabled:cursor-default ${
                                  selected
                                    ? 'border-[#FF1E32] bg-[#FF1E32]/10'
                                    : 'border-white/15 bg-[#050505] hover:border-white/40'
                                }`}
                              >
                                <div
                                  className="absolute inset-y-0 start-0 bg-[#FF1E32]/15 transition-all"
                                  style={{ width: `${pct}%` }}
                                  aria-hidden="true"
                                />
                                <div className="relative flex items-center justify-between gap-2 text-xs">
                                  <span className="font-medium text-white">{opt.label}</span>
                                  <span className="text-[#A1A1AA] tabular-nums">
                                    {count} ({pct}%)
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-[#71717A] pt-1">
                          <span className="tabular-nums">{total} total votes</span>
                          {poll.endsAt && <span>Ends {poll.endsAt}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- EVENTS & RSVP ---------------- */}
          {view === 'events' && (
            <div className="p-4 sm:p-6 lg:p-8 space-y-6">
              <div>
                <h1
                  className="text-3xl font-bold uppercase text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Community Events
                </h1>
                <p className="text-sm text-[#A1A1AA]">
                  Workshops, tech sessions, Q&amp;As, and esports community gatherings.
                </p>
              </div>
              {events.length === 0 ? (
                <div className="bg-[#111114] border border-white/10 p-8 text-center text-sm text-[#A1A1AA]">
                  No events scheduled yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {events.map((ev) => {
                    const registered = myEventRegs[ev.id]?.status === 'registered';
                    return (
                      <div key={ev.id} className="bg-[#111114] border border-white/10 p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="px-2 py-0.5 bg-[#FF1E32]/15 text-[#FF1E32] font-semibold uppercase">
                            {ev.category}
                          </span>
                          <span className="uppercase text-[#A1A1AA]">{ev.status}</span>
                        </div>
                        <h2 className="text-lg font-semibold text-white">{ev.title}</h2>
                        <p className="text-xs text-[#FF1E32] font-medium">{ev.eventDate}</p>
                        <p className="text-sm text-[#A1A1AA] whitespace-pre-wrap">{ev.description}</p>
                        {ev.locationOrUrl && (
                          <div className="text-xs text-[#A1A1AA]">
                            {isSafeDisplayUrl(ev.locationOrUrl) &&
                            ev.locationOrUrl.startsWith('http') ? (
                              <a
                                href={ev.locationOrUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-white hover:text-[#FF1E32] underline"
                              >
                                Event Link <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span>Location: {ev.locationOrUrl}</span>
                            )}
                          </div>
                        )}
                        <div className="pt-2">
                          <button
                            type="button"
                            disabled={ev.status === 'cancelled' || ev.status === 'completed'}
                            onClick={() => void handleToggleEventRsvp(ev)}
                            className={`px-4 py-2 text-xs font-semibold chamfer-sm cursor-pointer disabled:opacity-40 ${
                              registered
                                ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300'
                                : 'bg-[#FF1E32] hover:bg-[#B80020] text-white'
                            }`}
                          >
                            {registered ? 'Registered — Withdraw' : 'Register for Event'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- SUGGESTIONS & Q&A ---------------- */}
          {view === 'suggestions' && (
            <div className="p-4 sm:p-6 lg:p-8 space-y-6">
              <div>
                <h1
                  className="text-3xl font-bold uppercase text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Suggestions &amp; Q&amp;A
                </h1>
                <p className="text-sm text-[#A1A1AA]">
                  Submit ideas for PRIME ESPORT or ask questions for staff and members.
                </p>
              </div>

              {user ? (
                <form
                  onSubmit={(e) => void handleCreateSuggestion(e)}
                  className="bg-[#111114] border border-white/10 p-5 space-y-3"
                >
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSugType('suggestion')}
                      className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                        sugType === 'suggestion'
                          ? 'bg-[#FF1E32] border-[#FF1E32] text-white'
                          : 'border-white/15 text-[#A1A1AA]'
                      }`}
                    >
                      Suggestion
                    </button>
                    <button
                      type="button"
                      onClick={() => setSugType('qa')}
                      className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                        sugType === 'qa'
                          ? 'bg-[#FF1E32] border-[#FF1E32] text-white'
                          : 'border-white/15 text-[#A1A1AA]'
                      }`}
                    >
                      Question (Q&amp;A)
                    </button>
                  </div>
                  <input
                    required
                    minLength={3}
                    maxLength={160}
                    placeholder={sugType === 'qa' ? 'Your question title...' : 'Suggestion title...'}
                    value={sugTitle}
                    onChange={(e) => setSugTitle(e.target.value)}
                    className={inputCls}
                  />
                  <textarea
                    required
                    minLength={5}
                    maxLength={3000}
                    rows={3}
                    placeholder="Provide clear context and details..."
                    value={sugBody}
                    onChange={(e) => setSugBody(e.target.value)}
                    className={inputCls}
                  />
                  <button
                    type="submit"
                    disabled={sugSubmitting}
                    className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
                  >
                    {sugSubmitting ? 'Submitting...' : sugType === 'qa' ? 'Post Question' : 'Submit Suggestion'}
                  </button>
                </form>
              ) : (
                <div className="bg-[#111114] border border-white/10 p-5 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-[#A1A1AA]">Sign in to submit suggestions or upvote items.</p>
                  <GoogleSignInButton onClick={() => void signInGoogle('auto').catch(() => {})} />
                </div>
              )}

              <div className="flex gap-2">
                {(['all', 'suggestion', 'qa'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSuggestionFilter(f)}
                    className={`px-3 py-1.5 text-xs border cursor-pointer capitalize ${
                      suggestionFilter === f
                        ? 'bg-white/10 border-white/40 text-white'
                        : 'border-white/10 text-[#A1A1AA]'
                    }`}
                  >
                    {f === 'qa' ? 'Q&A' : f}
                  </button>
                ))}
              </div>

              {filteredSuggestions.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">No entries posted yet.</p>
              ) : (
                <div className="space-y-4">
                  {filteredSuggestions.map((item) => {
                    const upvoters = Array.isArray(item.upvoters) ? item.upvoters : [];
                    const upvoted = Boolean(user && upvoters.includes(user.uid));
                    return (
                      <div key={item.id} className="bg-[#111114] border border-white/10 p-5 space-y-3">
                        <div className="flex items-start justify-between gap-4">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[10px] uppercase">
                              <span className="px-2 py-0.5 bg-white/10 text-white">
                                {item.type === 'qa' ? 'Q&A' : 'Suggestion'}
                              </span>
                              <span className="px-2 py-0.5 border border-[#FF1E32]/40 text-[#FF1E32]">
                                {item.status}
                              </span>
                              <span className="text-[#71717A] normal-case">
                                {item.authorName} · {formatRelativeTime(item.createdAt)}
                              </span>
                            </div>
                            <h3 className="text-base font-semibold text-white">{item.title}</h3>
                            <p className="text-sm text-[#A1A1AA] whitespace-pre-wrap">{item.body}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleToggleUpvote(item)}
                            className={`px-3 py-2 border flex flex-col items-center gap-0.5 shrink-0 cursor-pointer ${
                              upvoted
                                ? 'bg-[#FF1E32]/20 border-[#FF1E32] text-white'
                                : 'bg-[#050505] border-white/15 text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span className="text-xs font-semibold tabular-nums">
                              {upvoters.length}
                            </span>
                          </button>
                        </div>

                        {item.staffResponse && (
                          <div className="bg-[#050505] border-s-2 border-[#FF1E32] p-3 text-xs space-y-1">
                            <p className="font-semibold text-[#FF1E32]">Official Staff Response</p>
                            <p className="text-white/85 whitespace-pre-wrap">{item.staffResponse}</p>
                          </div>
                        )}

                        {isModerator && (
                          <div className="pt-2 border-t border-white/10">
                            {modEditingSugId === item.id ? (
                              <div className="space-y-2">
                                <select
                                  value={modSugStatus}
                                  onChange={(e) =>
                                    setModSugStatus(e.target.value as CommunitySuggestion['status'])
                                  }
                                  className={inputCls}
                                >
                                  <option value="open">Open</option>
                                  <option value="planned">Planned</option>
                                  <option value="answered">Answered</option>
                                  <option value="closed">Closed</option>
                                </select>
                                <textarea
                                  rows={2}
                                  placeholder="Write official staff response..."
                                  value={modSugResponse}
                                  onChange={(e) => setModSugResponse(e.target.value)}
                                  className={inputCls}
                                />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveModSuggestion(item.id)}
                                    className="px-3 py-1 bg-[#FF1E32] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Save Response
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setModEditingSugId(null)}
                                    className="px-3 py-1 border border-white/15 text-xs text-[#A1A1AA] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setModEditingSugId(item.id);
                                  setModSugStatus(item.status);
                                  setModSugResponse(item.staffResponse || '');
                                }}
                                className="text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                              >
                                Respond / Update status
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- MEMBERS DIRECTORY ---------------- */}
          {view === 'members' && (
            <div className="p-4 sm:p-6 lg:p-8 space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1
                    className="text-3xl font-bold uppercase text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Member Directory
                  </h1>
                  <p className="text-sm text-[#A1A1AA]">
                    Public community profiles only. Private emails are never exposed.
                  </p>
                </div>
                <input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search members..."
                  className="w-full sm:w-64 bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              {filteredMembers.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">No members found.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredMembers.map((m) => (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() => {
                        setProfileModalMember(m);
                        setBioDraft(m.bio || '');
                        setEditingBio(false);
                      }}
                      className="bg-[#111114] border border-white/10 hover:border-[#FF1E32] p-4 text-start space-y-3 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        {isSafeDisplayUrl(m.photoURL) ? (
                          <img
                            src={m.photoURL}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-[#050505] border border-white/15 flex items-center justify-center text-sm font-bold text-[#FF1E32] shrink-0">
                            {(m.displayName || 'M')[0].toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm font-semibold text-white truncate">
                              {m.displayName}
                            </p>
                            {m.verifiedMember && (
                              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            )}
                          </div>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 text-[10px] border ${getRoleBadgeClass(m.role)}`}
                          >
                            {formatRoleLabel(m.role)}
                          </span>
                        </div>
                      </div>
                      {m.bio && <p className="text-xs text-[#A1A1AA] line-clamp-2">{m.bio}</p>}
                      <div className="flex items-center justify-between text-[11px] text-[#71717A] pt-1 border-t border-white/10">
                        <span className="tabular-nums">{m.messageCount || 0} messages</span>
                        <span className="tabular-nums">
                          {(m.achievements || []).length} badges
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ---------------- NOTIFICATIONS & PREFERENCES ---------------- */}
          {view === 'notifications' && (
            <div className="p-4 sm:p-6 lg:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1
                    className="text-3xl font-bold uppercase text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Notification Center
                  </h1>
                  <p className="text-sm text-[#A1A1AA]">
                    Replies, reactions, official announcements, and moderation notices.
                  </p>
                </div>
                {user && unreadNotifCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllNotifsRead()}
                    className="px-4 py-2 border border-white/20 hover:border-[#FF1E32] text-xs font-medium text-white cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              {!user ? (
                <div className="bg-[#111114] border border-white/10 p-6 space-y-4">
                  <p className="text-sm text-[#A1A1AA]">
                    Sign in to view notifications and customize your notification preferences.
                  </p>
                  <GoogleSignInButton onClick={() => void signInGoogle('auto').catch(() => {})} />
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 bg-[#111114] border border-white/10 divide-y divide-white/10">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-sm text-[#A1A1AA]">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-4 flex items-start justify-between gap-3 ${
                            n.read ? 'opacity-70' : 'bg-[#FF1E32]/[0.04]'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-medium text-white">{n.title}</p>
                            <p className="text-xs text-[#A1A1AA]">{n.message}</p>
                            <p className="text-[11px] text-[#71717A]">
                              {formatRelativeTime(n.createdAt)}
                              {n.linkChannel && (
                                <button
                                  type="button"
                                  onClick={() => openChannel(n.linkChannel!)}
                                  className="ms-2 text-[#FF1E32] hover:underline cursor-pointer"
                                >
                                  Open #{n.linkChannel}
                                </button>
                              )}
                            </p>
                          </div>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => void handleMarkNotifRead(n.id)}
                              className="text-xs text-[#A1A1AA] hover:text-white shrink-0 cursor-pointer"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="bg-[#111114] border border-white/10 p-5 space-y-4 h-fit">
                    <h2 className="text-sm font-semibold uppercase tracking-wide text-white">
                      Notification Preferences
                    </h2>
                    <div className="space-y-3 text-xs">
                      {(
                        [
                          ['notifyReplies', 'Message replies'],
                          ['notifyReactions', 'Message reactions'],
                          ['notifyAnnouncements', 'Official announcements'],
                          ['notifyEvents', 'Community events'],
                          ['notifyPolls', 'Polls & voting'],
                          ['notifyModeration', 'Moderation updates'],
                        ] as const
                      ).map(([key, label]) => (
                        <label key={key} className="flex items-center justify-between gap-3 cursor-pointer">
                          <span className="text-[#A1A1AA]">{label}</span>
                          <input
                            type="checkbox"
                            checked={privateState[key]}
                            onChange={(e) => void savePrivateState({ [key]: e.target.checked })}
                            className="accent-[#FF1E32]"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------------- GUIDELINES ---------------- */}
          {view === 'guidelines' && (
            <div className="p-4 sm:p-6 lg:p-8 max-w-3xl space-y-6">
              <div>
                <h1
                  className="text-3xl font-bold uppercase text-white"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Community Guidelines
                </h1>
                <p className="text-sm text-[#A1A1AA]">
                  Standards enforced across all PRIME COMMUNITY channels and events.
                </p>
              </div>
              <div className="bg-[#111114] border border-white/10 p-6 sm:p-8 whitespace-pre-wrap text-sm text-white/85 leading-relaxed">
                {settings.guidelines || DEFAULT_COMMUNITY_GUIDELINES}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Member Profile Modal */}
      {profileModalMember && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#111114] border border-white/15 p-6 chamfer-card space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                {isSafeDisplayUrl(profileModalMember.photoURL) ? (
                  <img
                    src={profileModalMember.photoURL}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-full object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[#050505] border border-white/15 flex items-center justify-center text-xl font-bold text-[#FF1E32] shrink-0">
                    {(profileModalMember.displayName || 'M')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-lg font-bold text-white truncate">
                      {profileModalMember.displayName}
                    </h2>
                    {profileModalMember.verifiedMember && (
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span
                      className={`px-2 py-0.5 text-[10px] border ${getRoleBadgeClass(profileModalMember.role)}`}
                    >
                      {formatRoleLabel(profileModalMember.role)}
                    </span>
                    {profileModalMember.badge && (
                      <span className="px-2 py-0.5 text-[10px] border border-white/20 text-white">
                        {profileModalMember.badge}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProfileModalMember(null)}
                className="text-[#A1A1AA] hover:text-white p-1 cursor-pointer"
                aria-label="Close profile"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A]">
                  Bio
                </p>
                {user?.uid === profileModalMember.uid && !editingBio && (
                  <button
                    type="button"
                    onClick={() => {
                      setBioDraft(profileModalMember.bio || '');
                      setEditingBio(true);
                    }}
                    className="text-[11px] text-[#FF1E32] hover:underline cursor-pointer"
                  >
                    Edit bio
                  </button>
                )}
              </div>
              {editingBio ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    maxLength={400}
                    value={bioDraft}
                    onChange={(e) => setBioDraft(e.target.value)}
                    className={inputCls}
                    placeholder="Share a short bio about your skills or games..."
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveOwnBio()}
                      className="px-3 py-1 bg-[#FF1E32] text-white text-xs font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingBio(false)}
                      className="px-3 py-1 border border-white/15 text-xs text-[#A1A1AA] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#A1A1AA]">
                  {profileModalMember.bio || 'No bio added yet.'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs border-y border-white/10 py-3">
              <div>
                <p className="text-[#71717A]">Messages</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {profileModalMember.messageCount || 0}
                </p>
              </div>
              <div>
                <p className="text-[#71717A]">Joined</p>
                <p className="text-white mt-0.5">
                  {formatTimestamp(profileModalMember.joinedAt)}
                </p>
              </div>
            </div>

            {(profileModalMember.achievements || []).length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-widest text-[#71717A]">
                  Badges &amp; Achievements
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {profileModalMember.achievements.map((id) => {
                    const meta = COMMUNITY_ACHIEVEMENTS[id];
                    return (
                      <span
                        key={id}
                        title={meta?.description || id}
                        className="px-2 py-1 text-[11px] bg-[#050505] border border-white/15 text-white"
                      >
                        {meta?.label || id}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  const targetUid = profileModalMember.uid;
                  setProfileModalMember(null);
                  navigate(`/profile/${targetUid}`);
                }}
                className="w-full py-2 bg-[#050505] border border-white/15 hover:border-[#FF1E32] text-xs font-semibold text-white cursor-pointer"
              >
                View Full Public Profile
              </button>
            </div>

            {user && user.uid !== profileModalMember.uid && (
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => void handleToggleBlock(profileModalMember.uid)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-white/20 hover:border-white text-xs text-white cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  {privateState.blockedUserIds.includes(profileModalMember.uid)
                    ? 'Unblock User'
                    : 'Block User'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReportTarget({
                      targetType: 'user',
                      targetId: profileModalMember.uid,
                      targetAuthorUid: profileModalMember.uid,
                      label: `Member ${profileModalMember.displayName}`,
                    });
                    setProfileModalMember(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#FF1E32]/40 hover:bg-[#FF1E32]/15 text-xs text-[#FF1E32] cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" /> Report User
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSubmitReport(e)}
            className="w-full max-w-md bg-[#111114] border border-white/15 p-6 chamfer-card space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-white">Submit Report</h2>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Reporting: <strong className="text-white">{reportTarget.label}</strong>
            </p>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className={inputCls}
            >
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <textarea
              rows={3}
              maxLength={1000}
              placeholder="Optional additional context for moderators..."
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              className={inputCls}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="px-4 py-2 text-xs text-[#A1A1AA] border border-white/15 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
              >
                Submit Report
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Message ConfirmModal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Remove Message"
        description="Are you sure you want to remove this message from the channel? Moderators record removals in the moderation log."
        confirmLabel="Remove Message"
        destructive
        onConfirm={() => void handleConfirmDeleteMessage()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
