import { useEffect, useState, FormEvent, useCallback } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  query,
  where,
  limit,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import {
  LayoutDashboard,
  User as UserIcon,
  Link2,
  Trophy,
  LifeBuoy,
  Bell,
  ShieldCheck,
  Lock,
  Send,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  History,
  UserCog,
} from 'lucide-react';
import {
  db,
  formatTimestamp,
  OperationType,
  handleFirestoreError,
  resendVerificationEmail,
  changeAccountPassword,
  formatAuthError,
} from '../lib/firebase';
import { useApp } from '../context/AppContext';
import {
  RegistrationItem,
  SupportTicket,
  TicketReply,
  UserNotification,
  TicketPriority,
  AvatarSourceType,
  ProfileVisibility,
  LoginHistoryEntry,
} from '../lib/types';
import { ConfirmModal } from '../components/ConfirmModal';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { AvatarEditor } from '../components/AvatarEditor';
import { isSafeAvatarUrl } from '../lib/avatars';
import { formatPlatformRoleLabel, getPlatformRoleBadgeClass } from '../lib/permissions';

type DashTab =
  | 'overview'
  | 'profile'
  | 'privacy'
  | 'linked'
  | 'esports'
  | 'support'
  | 'notifications'
  | 'security';

interface SessionStatusPayload {
  active?: boolean;
  email?: string;
  expiresAt?: string;
  exp?: number;
}

export function UserDashboard() {
  const {
    user,
    profile,
    authReady,
    authError,
    staffRole,
    isOwner,
    isStaff,
    isTournamentManager,
    gmailToken,
    signInGoogle,
    connectGmail,
    disconnectGmail,
    signOut,
    refreshProfile,
    navigate,
  } = useApp();

  const [tab, setTab] = useState<DashTab>('overview');
  const [registrations, setRegistrations] = useState<RegistrationItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [loginHistory, setLoginHistory] = useState<LoginHistoryEntry[]>([]);
  const [sessionStatus, setSessionStatus] = useState<SessionStatusPayload | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [replies, setReplies] = useState<TicketReply[]>([]);
  const [replyText, setReplyText] = useState('');

  // Profile form
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  // Privacy form
  const [profileVisibility, setProfileVisibility] = useState<ProfileVisibility>('public');
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);
  const [notifyReplies, setNotifyReplies] = useState(true);
  const [notifyReactions, setNotifyReactions] = useState(true);
  const [notifyAnnouncements, setNotifyAnnouncements] = useState(true);
  const [notifyTournaments, setNotifyTournaments] = useState(true);
  const [notifySecurity, setNotifySecurity] = useState(true);
  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);

  // Security forms
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [securityBusy, setSecurityBusy] = useState(false);

  // Ticket creation form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState<SupportTicket['category']>('general');
  const [ticketPriority, setTicketPriority] = useState<TicketPriority>('normal');
  const [ticketDesc, setTicketDesc] = useState('');
  const [ticketNotice, setTicketNotice] = useState<string | null>(null);

  // Confirm dialogs
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [withdrawTarget, setWithdrawTarget] = useState<RegistrationItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || '');
      setBio(profile.bio || '');
      setProfileVisibility(profile.profileVisibility || 'public');
      setShowOnlineStatus(profile.showOnlineStatus !== false);
      setNotifyReplies(profile.notifyReplies !== false);
      setNotifyReactions(profile.notifyReactions !== false);
      setNotifyAnnouncements(profile.notifyAnnouncements !== false);
      setNotifyTournaments(profile.notifyTournaments !== false);
      setNotifySecurity(profile.notifySecurity !== false);
    }
  }, [profile]);

  const loadData = useCallback(async () => {
    if (!user) return;
    const [regRes, tickRes, notifRes, loginRes] = await Promise.allSettled([
      getDocs(query(collection(db, 'registrations'), where('userId', '==', user.uid), limit(50))),
      getDocs(query(collection(db, 'supportTickets'), where('userId', '==', user.uid), limit(50))),
      getDocs(query(collection(db, 'users', user.uid, 'notifications'), limit(50))),
      getDocs(
        query(
          collection(db, 'users', user.uid, 'loginHistory'),
          orderBy('createdAt', 'desc'),
          limit(20)
        )
      ),
    ]);

    if (regRes.status === 'fulfilled') {
      setRegistrations(
        regRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RegistrationItem, 'id'>) }))
      );
    }
    if (tickRes.status === 'fulfilled') {
      setTickets(
        tickRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }))
      );
    }
    if (notifRes.status === 'fulfilled') {
      setNotifications(
        notifRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserNotification, 'id'>) }))
      );
    }
    if (loginRes.status === 'fulfilled') {
      setLoginHistory(
        loginRes.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoginHistoryEntry, 'id'>) }))
      );
    } else {
      // Fallback without orderBy in case composite index is still initializing
      try {
        const snap = await getDocs(query(collection(db, 'users', user.uid, 'loginHistory'), limit(20)));
        setLoginHistory(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LoginHistoryEntry, 'id'>) }))
        );
      } catch {
        setLoginHistory([]);
      }
    }

    try {
      const res = await fetch('/api/auth/session-status', { credentials: 'include' });
      if (res.ok) {
        const payload = (await res.json()) as SessionStatusPayload;
        setSessionStatus(payload);
      }
    } catch {
      setSessionStatus(null);
    }
  }, [user]);

  useEffect(() => {
    if (authReady && user) {
      void loadData();
    }
  }, [authReady, user, loadData]);

  const loadReplies = async (ticket: SupportTicket) => {
    setSelectedTicket(ticket);
    try {
      const snap = await getDocs(query(collection(db, 'supportTickets', ticket.id, 'replies'), limit(100)));
      setReplies(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TicketReply, 'id'>) })));
    } catch {
      setReplies([]);
    }
  };

  if (!authReady) {
    return (
      <div className="mx-auto max-w-[1440px] px-6 py-20 text-center text-sm text-[#A1A1AA]">
        Loading account...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <div className="bg-[#111114] border border-white/15 p-10 chamfer-card space-y-5">
          <h1 className="text-3xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
            Sign In Required
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            Sign in to view your profile, privacy controls, esports registrations, support tickets, notifications, and security settings.
          </p>
          <GoogleSignInButton
            onClick={() => {
              void signInGoogle('auto').catch(() => {});
            }}
            className="w-full justify-center"
          />
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="w-full px-4 py-2.5 bg-[#050505] border border-white/15 hover:border-[#FF1E32] text-sm text-white cursor-pointer"
          >
            More Sign-In Options (Email / Password)
          </button>
          {authError && (
            <p role="alert" className="text-xs text-[#FF1E32] leading-relaxed">
              {authError}
            </p>
          )}
        </div>
      </div>
    );
  }

  const syncCommunityMirror = async (fields: {
    displayName?: string;
    photoURL?: string;
    bio?: string;
    profileVisibility?: ProfileVisibility;
    showOnlineStatus?: boolean;
  }) => {
    const memberRef = doc(db, 'communityMembers', user.uid);
    try {
      const snap = await getDoc(memberRef);
      const safeName = (fields.displayName ?? profile?.displayName ?? user.displayName ?? 'Member')
        .trim()
        .slice(0, 80) || 'Member';
      const safePhoto = fields.photoURL !== undefined ? fields.photoURL : (profile?.photoURL || user.photoURL || '');
      const safeBio = (fields.bio !== undefined ? fields.bio : (profile?.bio || '')).slice(0, 400);

      if (snap.exists()) {
        const updatePayload: Record<string, unknown> = {
          displayName: safeName,
          photoURL: safePhoto,
          bio: safeBio,
          updatedAt: serverTimestamp(),
        };
        if (fields.profileVisibility !== undefined) {
          updatePayload.profileVisibility = fields.profileVisibility;
        }
        if (fields.showOnlineStatus !== undefined) {
          updatePayload.showOnlineStatus = fields.showOnlineStatus;
        }
        await updateDoc(memberRef, updatePayload);
      } else {
        const allowedCreateRole = isOwner
          ? 'owner'
          : staffRole === 'admin'
            ? 'admin'
            : staffRole === 'moderator'
              ? 'moderator'
              : staffRole === 'editor'
                ? 'editor'
                : staffRole === 'tournament_manager'
                  ? 'tournament_manager'
                  : 'member';
        await setDoc(memberRef, {
          uid: user.uid,
          displayName: safeName,
          photoURL: isSafeAvatarUrl(safePhoto) ? safePhoto : '',
          bio: safeBio,
          profileVisibility: fields.profileVisibility || profile?.profileVisibility || 'public',
          showOnlineStatus: fields.showOnlineStatus !== undefined ? fields.showOnlineStatus : (profile?.showOnlineStatus !== false),
          role: allowedCreateRole,
          verifiedMember: isStaff,
          achievements: [],
          messageCount: 0,
          mutedUntil: null,
          suspendedUntil: null,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Community mirror sync is best-effort and never blocks profile saves
    }
  };

  const handleSaveAvatar = async (url: string, avatarType: AvatarSourceType) => {
    setActionError(null);
    await updateDoc(doc(db, 'users', user.uid), {
      photoURL: url.slice(0, 500),
      avatarType,
      updatedAt: serverTimestamp(),
    });
    await syncCommunityMirror({ photoURL: url.slice(0, 500) });
    await refreshProfile();
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);
    setActionError(null);
    const cleanName = displayName.trim().slice(0, 80);
    const cleanBio = bio.trim().slice(0, 400);
    if (!cleanName) {
      setActionError('Display name cannot be empty.');
      return;
    }
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        displayName: cleanName,
        bio: cleanBio,
        updatedAt: serverTimestamp(),
      });
      await syncCommunityMirror({ displayName: cleanName, bio: cleanBio });
      await refreshProfile();
      setProfileNotice('Profile details saved and synchronized.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      } catch {
        setActionError('Unable to save profile changes.');
      }
    }
  };

  const handleSavePrivacy = async (e: FormEvent) => {
    e.preventDefault();
    setPrivacyNotice(null);
    setActionError(null);
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        profileVisibility,
        showOnlineStatus,
        notifyReplies,
        notifyReactions,
        notifyAnnouncements,
        notifyTournaments,
        notifySecurity,
        updatedAt: serverTimestamp(),
      });
      await syncCommunityMirror({ profileVisibility, showOnlineStatus });
      await refreshProfile();
      setPrivacyNotice('Privacy and notification preferences updated.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      } catch {
        setActionError('Unable to update privacy preferences.');
      }
    }
  };

  const handleResendVerification = async () => {
    setSecurityNotice(null);
    setSecurityError(null);
    setSecurityBusy(true);
    try {
      await resendVerificationEmail();
      setSecurityNotice('Verification email sent. Check your inbox and refresh once verified.');
    } catch (err) {
      setSecurityError(formatAuthError(err));
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setSecurityNotice(null);
    setSecurityError(null);
    if (newPassword.length < 8) {
      setSecurityError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSecurityError('New password confirmation does not match.');
      return;
    }
    setSecurityBusy(true);
    try {
      await changeAccountPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSecurityNotice('Password updated securely.');
    } catch (err) {
      setSecurityError(formatAuthError(err));
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    setTicketNotice(null);
    setActionError(null);
    try {
      const ticketNumber = `PE-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      await addDoc(collection(db, 'supportTickets'), {
        ticketNumber,
        userId: user.uid,
        userEmail: user.email || '',
        subject: ticketSubject.trim().slice(0, 160),
        category: ticketCategory,
        priority: ticketPriority,
        status: 'open',
        description: ticketDesc.trim().slice(0, 4000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTicketSubject('');
      setTicketDesc('');
      setTicketNotice(`Support ticket ${ticketNumber} created.`);
      await loadData();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'supportTickets');
      } catch {
        setActionError('Unable to create ticket. Verify your account email is verified.');
      }
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setActionError(null);
    try {
      await addDoc(collection(db, 'supportTickets', selectedTicket.id, 'replies'), {
        ticketId: selectedTicket.id,
        authorUid: user.uid,
        authorName: profile?.displayName || user.displayName || 'User',
        isStaff: false,
        message: replyText.trim().slice(0, 3000),
        createdAt: serverTimestamp(),
      });
      setReplyText('');
      await loadReplies(selectedTicket);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `supportTickets/${selectedTicket.id}/replies`);
      } catch {
        setActionError('Unable to post reply.');
      }
    }
  };

  const handleMarkNotificationRead = async (notif: UserNotification) => {
    try {
      await updateDoc(doc(db, 'users', user.uid, 'notifications', notif.id), {
        read: true,
      });
      await loadData();
    } catch {
      // silent
    }
  };

  const handleWithdrawRegistration = async () => {
    if (!withdrawTarget) return;
    try {
      await updateDoc(doc(db, 'registrations', withdrawTarget.id), {
        status: 'withdrawn',
        updatedAt: serverTimestamp(),
      });
      setWithdrawTarget(null);
      await loadData();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${withdrawTarget.id}`);
      } catch {
        setActionError('Unable to withdraw registration.');
      }
    }
  };

  const handleRequestDeletion = async () => {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        deletionRequested: true,
        deletionRequestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await refreshProfile();
      setDeleteConfirmOpen(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      } catch {
        setActionError('Unable to submit deletion request.');
      }
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;
  const activeAvatarUrl = profile?.photoURL || user.photoURL || '';
  const safeAvatar = isSafeAvatarUrl(activeAvatarUrl) ? activeAvatarUrl : '';
  const effectiveRole = staffRole || profile?.role || 'member';

  const connectedProviders = new Set((user.providerData || []).map((p) => p.providerId));
  const hasGoogle = connectedProviders.has('google.com');
  const hasPassword = connectedProviders.has('password');

  const navItems: { id: DashTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'profile', label: 'Profile & Avatar', icon: UserIcon },
    { id: 'privacy', label: 'Privacy & Notifications', icon: Lock },
    { id: 'linked', label: 'Linked Accounts', icon: Link2 },
    { id: 'esports', label: 'My Esports', icon: Trophy },
    { id: 'support', label: 'Support', icon: LifeBuoy },
    { id: 'notifications', label: `Notifications${unreadCount > 0 ? ` (${unreadCount})` : ''}`, icon: Bell },
    { id: 'security', label: 'Security & Sessions', icon: ShieldCheck },
  ];

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-5 border-b border-white/10 pb-6">
        <div className="flex items-center gap-4">
          {safeAvatar ? (
            <img
              src={safeAvatar}
              alt={profile?.displayName || user.displayName || 'Member'}
              referrerPolicy="no-referrer"
              className="w-16 h-16 rounded-full object-cover border-2 border-[#FF1E32]/70 bg-[#111114] shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-[#111114] border-2 border-white/15 flex items-center justify-center shrink-0">
              <UserIcon className="w-7 h-7 text-[#71717A]" />
            </div>
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#FF1E32] mb-1">
              User Dashboard
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
              {profile?.displayName || user.displayName || 'Member'}
            </h1>
            <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-[#A1A1AA]">
              <span>{user.email}</span>
              <span>·</span>
              <span className={`px-2 py-0.5 border text-[11px] font-medium ${getPlatformRoleBadgeClass(effectiveRole)}`}>
                Role: {formatPlatformRoleLabel(effectiveRole)}
              </span>
              {profile?.suspended && (
                <span className="px-2 py-0.5 border border-[#FF1E32]/50 bg-[#FF1E32]/15 text-[#FF1E32] text-[11px] font-medium">
                  Account Suspended
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate(`/profile/${user.uid}`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#111114] border border-white/15 hover:border-white/40 text-white text-xs font-semibold cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Public Profile
          </button>
          <button
            type="button"
            onClick={() => navigate('/tournaments')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#111114] border border-white/15 hover:border-[#FF1E32] text-white text-xs font-semibold cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5 text-[#FF1E32]" />
            Tournaments
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => navigate('/admin/roles')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
            >
              <UserCog className="w-3.5 h-3.5" />
              Role Management
            </button>
          )}
          {staffRole && (
            <>
              <button
                type="button"
                onClick={() => navigate('/admin')}
                className="px-3.5 py-2 bg-[#111114] border border-[#FF1E32]/60 hover:bg-[#FF1E32] text-white text-xs font-semibold cursor-pointer"
              >
                Admin Dashboard
              </button>
              <button
                type="button"
                onClick={() => navigate('/control-panel')}
                className="px-3.5 py-2 bg-[#111114] border border-white/15 hover:border-[#FF1E32] text-white text-xs font-semibold cursor-pointer"
              >
                Control Panel
              </button>
            </>
          )}
        </div>
      </div>

      {actionError && (
        <div className="mb-6 bg-[#FF1E32]/10 border border-[#FF1E32]/40 px-4 py-3 text-sm text-[#FF1E32]">
          {actionError}
        </div>
      )}

      {profile?.suspended && (
        <div className="mb-6 bg-[#FF1E32]/10 border border-[#FF1E32]/50 px-4 py-3 text-sm text-[#FF1E32]">
          Your account is currently suspended.
          {profile.suspendedReason ? ` Reason: ${profile.suspendedReason}` : ''} Contact support for review.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <aside className="lg:col-span-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium text-start transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FF1E32]/15 text-white border-b border-[#FF1E32]'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        <div className="lg:col-span-9 min-w-0">
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-[#111114] border border-white/10 p-6">
                  <p className="text-xs text-[#A1A1AA]">Esports Registrations</p>
                  <p className="mt-2 text-3xl font-bold text-white tabular-nums">{registrations.length}</p>
                </div>
                <div className="bg-[#111114] border border-white/10 p-6">
                  <p className="text-xs text-[#A1A1AA]">Support Tickets</p>
                  <p className="mt-2 text-3xl font-bold text-white tabular-nums">{tickets.length}</p>
                </div>
                <div className="bg-[#111114] border border-white/10 p-6">
                  <p className="text-xs text-[#A1A1AA]">Unread Notifications</p>
                  <p className="mt-2 text-3xl font-bold text-white tabular-nums">{unreadCount}</p>
                </div>
              </div>

              <div className="bg-[#111114] border border-white/10 p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-white">Quick Actions</h2>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Host a community tournament, customize your avatar, or review your account visibility.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTab('profile')}
                    className="px-4 py-2 bg-[#050505] border border-white/15 hover:border-[#FF1E32] text-xs font-semibold text-white cursor-pointer"
                  >
                    Customize Avatar
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('privacy')}
                    className="px-4 py-2 bg-[#050505] border border-white/15 hover:border-[#FF1E32] text-xs font-semibold text-white cursor-pointer"
                  >
                    Privacy Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/tournaments')}
                    className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-xs font-semibold text-white chamfer-sm cursor-pointer"
                  >
                    {isTournamentManager ? 'Manage Tournaments' : 'Host a Tournament'}
                  </button>
                </div>
              </div>

              <div className="bg-[#111114] border border-white/10 p-6">
                <h2 className="text-base font-semibold text-white mb-4">Recent Notifications</h2>
                {notifications.length === 0 ? (
                  <p className="text-sm text-[#A1A1AA]">No notifications yet.</p>
                ) : (
                  <ul className="divide-y divide-white/10">
                    {notifications.slice(0, 5).map((n) => (
                      <li key={n.id} className="py-3 flex items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          {safeAvatar ? (
                            <img
                              src={safeAvatar}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-white/10 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#050505] border border-white/10 flex items-center justify-center shrink-0">
                              <Bell className="w-3.5 h-3.5 text-[#FF1E32]" />
                            </div>
                          )}
                          <div>
                            <p className="text-sm font-medium text-white">{n.title}</p>
                            <p className="text-xs text-[#A1A1AA] mt-0.5">{n.message}</p>
                          </div>
                        </div>
                        <span className="text-xs text-[#A1A1AA] shrink-0 tabular-nums">
                          {formatTimestamp(n.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="space-y-6">
              <AvatarEditor
                currentUrl={activeAvatarUrl}
                displayName={profile?.displayName || user.displayName || 'Member'}
                onSaveAvatar={handleSaveAvatar}
                getIdToken={() => user.getIdToken()}
              />

              <form onSubmit={handleSaveProfile} className="bg-[#111114] border border-white/10 p-6 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold text-white">Profile Details</h2>
                  <button
                    type="button"
                    onClick={() => navigate(`/profile/${user.uid}`)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF1E32] hover:underline cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    View Public Profile
                  </button>
                </div>
                {profileNotice && (
                  <p className="text-sm text-emerald-400 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" /> {profileNotice}
                  </p>
                )}
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Display Name</label>
                  <input
                    required
                    maxLength={80}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1.5">Bio</label>
                  <textarea
                    rows={4}
                    maxLength={400}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Share a short bio about your skills, games, or projects..."
                    className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                  <p className="text-[11px] text-[#71717A] mt-1 text-end tabular-nums">{bio.length}/400</p>
                </div>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
                >
                  Save Profile
                </button>
              </form>
            </div>
          )}

          {tab === 'privacy' && (
            <form onSubmit={handleSavePrivacy} className="bg-[#111114] border border-white/10 p-6 sm:p-7 space-y-6 max-w-2xl">
              <div>
                <h2 className="text-lg font-semibold text-white">Privacy &amp; Visibility Controls</h2>
                <p className="text-xs text-[#A1A1AA] mt-1">
                  Control who can view your public profile page, online presence, and notifications. Private account emails are never displayed publicly.
                </p>
              </div>
              {privacyNotice && (
                <p className="text-sm text-emerald-400 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" /> {privacyNotice}
                </p>
              )}

              <div className="space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
                  Public Profile Visibility
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      { value: 'public', label: 'Public', desc: 'Visible to everyone' },
                      { value: 'members', label: 'Members Only', desc: 'Signed-in members' },
                      { value: 'private', label: 'Private', desc: 'Only you & staff' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setProfileVisibility(opt.value)}
                      className={`p-3.5 text-start border transition-colors cursor-pointer ${
                        profileVisibility === opt.value
                          ? 'bg-[#FF1E32]/15 border-[#FF1E32] text-white'
                          : 'bg-[#050505] border-white/10 text-[#A1A1AA] hover:border-white/30'
                      }`}
                    >
                      <p className="text-sm font-semibold">{opt.label}</p>
                      <p className="text-[11px] mt-0.5 text-[#A1A1AA]">{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-white/10">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
                  Activity &amp; Notification Preferences
                </p>
                {[
                  {
                    label: 'Show online status indicator in Community Hub',
                    checked: showOnlineStatus,
                    onChange: setShowOnlineStatus,
                  },
                  { label: 'Reply notifications', checked: notifyReplies, onChange: setNotifyReplies },
                  { label: 'Reaction notifications', checked: notifyReactions, onChange: setNotifyReactions },
                  {
                    label: 'Official announcements',
                    checked: notifyAnnouncements,
                    onChange: setNotifyAnnouncements,
                  },
                  {
                    label: 'Tournament updates & schedules',
                    checked: notifyTournaments,
                    onChange: setNotifyTournaments,
                  },
                  {
                    label: 'Account & security alerts',
                    checked: notifySecurity,
                    onChange: setNotifySecurity,
                  },
                ].map((item) => (
                  <label key={item.label} className="flex items-center justify-between gap-4 py-2 cursor-pointer">
                    <span className="text-sm text-[#D4D4D8]">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={item.checked}
                      onChange={(e) => item.onChange(e.target.checked)}
                      className="w-4 h-4 accent-[#FF1E32]"
                    />
                  </label>
                ))}
              </div>

              <button
                type="submit"
                className="px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
              >
                Save Privacy Preferences
              </button>
            </form>
          )}

          {tab === 'linked' && (
            <div className="bg-[#111114] border border-white/10 p-7 space-y-4 max-w-2xl">
              <h2 className="text-lg font-semibold text-white">Linked Sign-In Methods</h2>
              <div className="divide-y divide-white/10">
                <div className="py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-white">Google Account</p>
                    <p className="text-xs text-[#A1A1AA]">
                      {hasGoogle
                        ? `${user.email} · ${user.emailVerified ? 'Verified' : 'Unverified'}`
                        : 'Not linked to this account.'}
                    </p>
                  </div>
                  <span className={`text-xs font-medium ${hasGoogle ? 'text-emerald-400' : 'text-[#A1A1AA]'}`}>
                    {hasGoogle ? 'Connected' : 'Not linked'}
                  </span>
                </div>
                <div className="py-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-white">PRIME Email &amp; Password</p>
                    <p className="text-xs text-[#A1A1AA]">
                      {hasPassword
                        ? `${user.email} · ${user.emailVerified ? 'Verified' : 'Verification pending'}`
                        : 'Password sign-in not linked to this account.'}
                    </p>
                  </div>
                  <span className={`text-xs font-medium ${hasPassword ? 'text-emerald-400' : 'text-[#A1A1AA]'}`}>
                    {hasPassword ? 'Connected' : 'Not linked'}
                  </span>
                </div>
                {isStaff && (
                  <div className="py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-white">Gmail Workspace Access (Staff Only)</p>
                      <p className="text-xs text-[#A1A1AA]">
                        Optional incremental permission kept strictly in memory — never requested during public sign-in.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-medium ${gmailToken ? 'text-emerald-400' : 'text-[#A1A1AA]'}`}>
                        {gmailToken ? 'Active' : 'Not connected'}
                      </span>
                      {gmailToken ? (
                        <button
                          type="button"
                          onClick={disconnectGmail}
                          className="px-3 py-1.5 border border-white/20 text-xs text-white hover:bg-white/10 cursor-pointer"
                        >
                          Disconnect
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActionError(null);
                            void connectGmail().catch((err: unknown) => {
                              setActionError(err instanceof Error ? err.message : 'Unable to connect Gmail.');
                            });
                          }}
                          className="px-3 py-1.5 bg-[#FF1E32] hover:bg-[#B80020] text-xs font-semibold text-white cursor-pointer"
                        >
                          Connect Gmail
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'esports' && (
            <div className="bg-[#111114] border border-white/10 p-7">
              <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                <h2 className="text-lg font-semibold text-white">My Esports Registrations</h2>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => navigate('/tournaments')}
                    className="text-xs font-semibold text-[#FF1E32] hover:underline cursor-pointer"
                  >
                    User-Created Tournaments
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/esports')}
                    className="text-xs font-semibold text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    Official Events
                  </button>
                </div>
              </div>
              {registrations.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">You have not registered for any official tournaments or competitions yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-start">
                    <thead className="text-xs text-[#A1A1AA] border-b border-white/10">
                      <tr>
                        <th className="py-2.5 pe-4 text-start font-medium">Event</th>
                        <th className="py-2.5 pe-4 text-start font-medium">Type</th>
                        <th className="py-2.5 pe-4 text-start font-medium">In-Game ID</th>
                        <th className="py-2.5 pe-4 text-start font-medium">Status</th>
                        <th className="py-2.5 text-end font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {registrations.map((r) => (
                        <tr key={r.id}>
                          <td className="py-3 pe-4 text-white">{r.targetTitle}</td>
                          <td className="py-3 pe-4 text-[#A1A1AA] capitalize">{r.targetType}</td>
                          <td className="py-3 pe-4 font-mono text-xs text-[#A1A1AA]">{r.inGameId}</td>
                          <td className="py-3 pe-4 text-[#A1A1AA] capitalize">{r.status}</td>
                          <td className="py-3 text-end">
                            {r.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => setWithdrawTarget(r)}
                                className="text-xs text-[#FF1E32] hover:underline cursor-pointer"
                              >
                                Withdraw
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'support' && (
            <div className="space-y-6">
              <form onSubmit={handleCreateTicket} className="bg-[#111114] border border-white/10 p-7 space-y-4">
                <h2 className="text-lg font-semibold text-white">Create Support Ticket</h2>
                {ticketNotice && <p className="text-sm text-emerald-400">{ticketNotice}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <input
                    required
                    minLength={3}
                    maxLength={160}
                    placeholder="Subject"
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    className="sm:col-span-3 bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                  <select
                    value={ticketCategory}
                    onChange={(e) => setTicketCategory(e.target.value as SupportTicket['category'])}
                    className="bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none"
                  >
                    <option value="general">General</option>
                    <option value="account">Account</option>
                    <option value="technical">Technical</option>
                    <option value="esports">Esports</option>
                    <option value="billing">Billing</option>
                  </select>
                  <select
                    value={ticketPriority}
                    onChange={(e) => setTicketPriority(e.target.value as TicketPriority)}
                    className="bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none"
                  >
                    <option value="low">Low Priority</option>
                    <option value="normal">Normal Priority</option>
                    <option value="high">High Priority</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <textarea
                  required
                  minLength={5}
                  maxLength={4000}
                  rows={3}
                  placeholder="Describe your issue or request..."
                  value={ticketDesc}
                  onChange={(e) => setTicketDesc(e.target.value)}
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
                >
                  Open Ticket
                </button>
              </form>

              <div className="bg-[#111114] border border-white/10 p-7">
                <h3 className="text-base font-semibold text-white mb-4">My Ticket History</h3>
                {tickets.length === 0 ? (
                  <p className="text-sm text-[#A1A1AA]">No support tickets submitted yet.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {tickets.map((tk) => (
                      <div key={tk.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-medium text-white">
                            <span className="font-mono text-xs text-[#FF1E32] me-2">{tk.ticketNumber}</span>
                            {tk.subject}
                          </p>
                          <p className="text-xs text-[#A1A1AA] capitalize mt-0.5">
                            {tk.category} · {tk.priority} · {tk.status.replace('_', ' ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void loadReplies(tk)}
                          className="text-xs font-semibold text-[#FF1E32] hover:underline cursor-pointer shrink-0"
                        >
                          Conversation
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {selectedTicket && (
                  <div className="mt-6 pt-6 border-t border-white/10 space-y-4">
                    <h4 className="text-sm font-semibold text-white">
                      {selectedTicket.ticketNumber}: {selectedTicket.subject}
                    </h4>
                    <p className="text-sm text-[#A1A1AA] bg-[#050505] p-4 border border-white/10">
                      {selectedTicket.description}
                    </p>
                    <div className="space-y-3">
                      {replies.map((r) => (
                        <div
                          key={r.id}
                          className={`p-3.5 text-sm border ${
                            r.isStaff
                              ? 'bg-[#FF1E32]/10 border-[#FF1E32]/30'
                              : 'bg-[#050505] border-white/10'
                          }`}
                        >
                          <p className="text-xs text-[#A1A1AA] mb-1">
                            {r.authorName} {r.isStaff ? '(Staff)' : ''} · {formatTimestamp(r.createdAt)}
                          </p>
                          <p className="text-white">{r.message}</p>
                        </div>
                      ))}
                    </div>
                    <form onSubmit={handleSendReply} className="flex gap-2">
                      <input
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write a reply..."
                        maxLength={3000}
                        className="flex-1 bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2 text-sm text-white outline-none"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" /> Reply
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'notifications' && (
            <div className="bg-[#111114] border border-white/10 p-7">
              <h2 className="text-lg font-semibold text-white mb-4">Notifications</h2>
              {notifications.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">You have no notifications.</p>
              ) : (
                <ul className="divide-y divide-white/10">
                  {notifications.map((n) => (
                    <li key={n.id} className="py-4 flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3">
                        {safeAvatar ? (
                          <img
                            src={safeAvatar}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover border border-white/10 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-[#050505] border border-white/10 flex items-center justify-center shrink-0">
                            <Bell className="w-4 h-4 text-[#FF1E32]" />
                          </div>
                        )}
                        <div>
                          <p className={`text-sm font-medium ${n.read ? 'text-[#A1A1AA]' : 'text-white'}`}>
                            {n.title}
                          </p>
                          <p className="text-xs text-[#A1A1AA] mt-1">{n.message}</p>
                        </div>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkNotificationRead(n)}
                          className="text-xs text-[#FF1E32] hover:underline cursor-pointer shrink-0"
                        >
                          Mark read
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'security' && (
            <div className="space-y-6">
              <div className="bg-[#111114] border border-white/10 p-7 space-y-5">
                <h2 className="text-lg font-semibold text-white">Account Security &amp; Session Status</h2>
                {securityNotice && (
                  <p className="text-xs text-emerald-400 flex items-center gap-1.5" role="status">
                    <CheckCircle2 className="w-4 h-4" /> {securityNotice}
                  </p>
                )}
                {securityError && (
                  <p className="text-xs text-[#FF1E32]" role="alert">
                    {securityError}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="bg-[#050505] border border-white/10 p-4 space-y-2">
                    <p className="text-xs uppercase tracking-widest text-[#A1A1AA]">Email Verification</p>
                    <p className={user.emailVerified ? 'text-emerald-400 font-medium' : 'text-amber-300 font-medium'}>
                      {user.emailVerified ? 'Verified' : 'Verification pending'}
                    </p>
                    {!user.emailVerified && (
                      <button
                        type="button"
                        disabled={securityBusy}
                        onClick={() => void handleResendVerification()}
                        className="text-xs font-semibold text-[#FF1E32] hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Resend verification email
                      </button>
                    )}
                  </div>
                  <div className="bg-[#050505] border border-white/10 p-4 space-y-2">
                    <p className="text-xs uppercase tracking-widest text-[#A1A1AA]">Signed HttpOnly Session Cookie</p>
                    <p className={sessionStatus?.active ? 'text-emerald-400 font-medium' : 'text-[#A1A1AA]'}>
                      {sessionStatus?.active
                        ? `Active (expires ${
                            sessionStatus.expiresAt
                              ? new Date(sessionStatus.expiresAt).toLocaleString()
                              : sessionStatus.exp
                                ? new Date(sessionStatus.exp).toLocaleString()
                                : 'within 24h'
                          })`
                        : 'Managed via Firebase Auth token'}
                    </p>
                    <p className="text-[11px] text-[#71717A]">
                      Tokens and secrets are never exposed in client UI or public profiles.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="px-5 py-2.5 bg-[#050505] border border-white/20 hover:border-white text-white text-sm font-medium cursor-pointer"
                  >
                    Revoke Current Session (Sign Out)
                  </button>
                  <button
                    type="button"
                    disabled={profile?.deletionRequested}
                    onClick={() => setDeleteConfirmOpen(true)}
                    className="px-5 py-2.5 bg-[#FF1E32]/15 border border-[#FF1E32]/40 hover:bg-[#FF1E32] text-[#FF1E32] hover:text-white text-sm font-medium cursor-pointer disabled:opacity-60"
                  >
                    {profile?.deletionRequested ? 'Deletion Request Submitted' : 'Request Account Deletion'}
                  </button>
                </div>
              </div>

              {hasPassword && (
                <form onSubmit={handleChangePassword} className="bg-[#111114] border border-white/10 p-7 space-y-4 max-w-xl">
                  <h3 className="text-base font-semibold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#FF1E32]" /> Change Password
                  </h3>
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    placeholder="Current password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    placeholder="New password (min 8 characters)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    placeholder="Confirm new password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                  <button
                    type="submit"
                    disabled={securityBusy}
                    className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
                  >
                    {securityBusy ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              )}

              <div className="bg-[#111114] border border-white/10 p-7">
                <h3 className="text-base font-semibold text-white flex items-center gap-2 mb-4">
                  <History className="w-4 h-4 text-[#FF1E32]" /> Recent Login History
                </h3>
                {loginHistory.length === 0 ? (
                  <p className="text-sm text-[#A1A1AA]">No sign-in history recorded yet for this account.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start">
                      <thead className="text-[#A1A1AA] border-b border-white/10">
                        <tr>
                          <th className="py-2 pe-4 text-start font-medium">Method</th>
                          <th className="py-2 pe-4 text-start font-medium">Device / Browser</th>
                          <th className="py-2 text-end font-medium">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {loginHistory.map((entry) => (
                          <tr key={entry.id}>
                            <td className="py-2.5 pe-4 text-white font-mono">{entry.provider}</td>
                            <td className="py-2.5 pe-4 text-[#A1A1AA] max-w-md truncate">{entry.deviceSummary}</td>
                            <td className="py-2.5 text-end text-[#A1A1AA] tabular-nums whitespace-nowrap">
                              {formatTimestamp(entry.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(withdrawTarget)}
        title="Withdraw Registration"
        description={`Withdraw your pending registration for "${withdrawTarget?.targetTitle || ''}"? You can submit a new registration while event registration remains open.`}
        confirmLabel="Withdraw"
        destructive
        onConfirm={() => void handleWithdrawRegistration()}
        onCancel={() => setWithdrawTarget(null)}
      />

      <ConfirmModal
        open={deleteConfirmOpen}
        title="Request Account Deletion"
        description="This submits a formal deletion request to PRIME ESPORT administrators. Active registrations and tickets will be reviewed before removal."
        confirmLabel="Submit Deletion Request"
        destructive
        onConfirm={() => void handleRequestDeletion()}
        onCancel={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
