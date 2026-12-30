import { useState, useEffect, useCallback, FormEvent } from 'react';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import {
  Hash,
  Megaphone,
  Calendar,
  BarChart3,
  Flag,
  Users,
  ScrollText,
  Settings,
  Plus,
  Trash2,
  Pin,
  ShieldCheck,
  VolumeX,
  Ban,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { db, formatTimestamp } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import {
  CommunityChannel,
  CommunityAnnouncement,
  CommunityEvent,
  CommunityPoll,
  CommunityReport,
  CommunityMember,
  CommunityModLog,
  CommunitySettings,
  CommunityVisibility,
  CommunityPostingPolicy,
} from '../lib/types';
import {
  DEFAULT_COMMUNITY_CHANNELS,
  DEFAULT_COMMUNITY_GUIDELINES,
  COMMUNITY_CHANNEL_CATEGORIES,
  COMMUNITY_ACHIEVEMENTS,
  formatRoleLabel,
  getRoleBadgeClass,
  isFutureTimestamp,
} from '../lib/community';
import { slugify } from '../lib/constants';
import { ConfirmModal } from './ConfirmModal';

type SubTab =
  | 'channels'
  | 'announcements'
  | 'events'
  | 'polls'
  | 'reports'
  | 'members'
  | 'logs'
  | 'settings';

export function CommunityAdminPanel() {
  const { user, profile, staffRole, isOwner, isAdmin, isEditor, isModerator } = useApp();
  const [subTab, setSubTab] = useState<SubTab>(isAdmin ? 'channels' : isModerator ? 'reports' : 'announcements');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Data
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [announcements, setAnnouncements] = useState<CommunityAnnouncement[]>([]);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [polls, setPolls] = useState<CommunityPoll[]>([]);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [modLogs, setModLogs] = useState<CommunityModLog[]>([]);

  // Confirm delete
  const [deleteTarget, setDeleteTarget] = useState<{
    col: string;
    id: string;
    label: string;
  } | null>(null);

  // Channel form
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [chForm, setChForm] = useState({
    name: '',
    slug: '',
    description: '',
    category: 'General',
    order: 13,
    visibility: 'public' as CommunityVisibility,
    postingPolicy: 'everyone' as CommunityPostingPolicy,
  });

  // Announcement form
  const [annForm, setAnnForm] = useState({
    title: '',
    body: '',
    category: 'Official',
    imageUrl: '',
    important: false,
    pinned: false,
    notifyAll: false,
  });

  // Event form
  const [evForm, setEvForm] = useState({
    title: '',
    description: '',
    category: 'Community',
    eventDate: '',
    locationOrUrl: '',
    status: 'upcoming' as CommunityEvent['status'],
    maxAttendees: 0,
  });

  // Poll form
  const [pollForm, setPollForm] = useState({
    question: '',
    description: '',
    optionsText: 'Option 1\nOption 2',
    endsAt: '',
  });

  // Settings form
  const [settingsForm, setSettingsForm] = useState<CommunitySettings>({
    welcomeHeading: 'Welcome to PRIME COMMUNITY',
    welcomeMessage:
      'Connect with developers, innovators, and esports competitors across PRIME ESPORT channels.',
    guidelines: DEFAULT_COMMUNITY_GUIDELINES,
    slowModeSeconds: 0,
    allowAttachments: true,
  });

  // Report resolution note
  const [reportNote, setReportNote] = useState<Record<string, string>>({});

  const actorName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Staff';

  const logModAction = async (
    action: string,
    targetUid = '',
    targetId = '',
    reason = '',
    durationHours = 0
  ) => {
    if (!user) return;
    await addDoc(collection(db, 'communityModLogs'), {
      actorUid: user.uid,
      actorName: actorName.slice(0, 80),
      action,
      targetUid,
      targetId,
      reason: reason.slice(0, 300),
      durationHours,
      createdAt: serverTimestamp(),
    });
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [chSnap, annSnap, evSnap, pollSnap, memSnap, setSnap] = await Promise.all([
        getDocs(query(collection(db, 'communityChannels'), orderBy('order', 'asc'), limit(100))),
        getDocs(query(collection(db, 'communityAnnouncements'), orderBy('createdAt', 'desc'), limit(50))),
        getDocs(query(collection(db, 'communityEvents'), orderBy('createdAt', 'desc'), limit(50))),
        getDocs(query(collection(db, 'communityPolls'), orderBy('createdAt', 'desc'), limit(50))),
        getDocs(query(collection(db, 'communityMembers'), limit(100))),
        getDocs(collection(db, 'communitySettings')),
      ]);

      setChannels(chSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityChannel, 'id'>) })));
      setAnnouncements(annSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityAnnouncement, 'id'>) })));
      setEvents(evSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityEvent, 'id'>) })));
      setPolls(pollSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPoll, 'id'>) })));
      setMembers(memSnap.docs.map((d) => ({ ...(d.data() as CommunityMember), uid: d.id })));

      const cfg = setSnap.docs.find((d) => d.id === 'config');
      if (cfg) {
        const data = cfg.data() as CommunitySettings;
        setSettingsForm({
          welcomeHeading: data.welcomeHeading || 'Welcome to PRIME COMMUNITY',
          welcomeMessage: data.welcomeMessage || '',
          guidelines: data.guidelines || DEFAULT_COMMUNITY_GUIDELINES,
          slowModeSeconds: Number(data.slowModeSeconds || 0),
          allowAttachments: data.allowAttachments !== false,
        });
      }

      if (isModerator) {
        const [repSnap, logSnap] = await Promise.all([
          getDocs(query(collection(db, 'communityReports'), orderBy('createdAt', 'desc'), limit(100))),
          getDocs(query(collection(db, 'communityModLogs'), orderBy('createdAt', 'desc'), limit(100))),
        ]);
        setReports(repSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityReport, 'id'>) })));
        setModLogs(logSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityModLog, 'id'>) })));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load community management data.');
    } finally {
      setLoading(false);
    }
  }, [isModerator]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const initializeDefaultChannels = async () => {
    if (!isAdmin) return;
    setError(null);
    setNotice(null);
    try {
      const existingIds = new Set(channels.map((c) => c.id));
      let createdCount = 0;
      for (const ch of DEFAULT_COMMUNITY_CHANNELS) {
        if (existingIds.has(ch.slug)) continue;
        await setDoc(doc(db, 'communityChannels', ch.slug), {
          ...ch,
          messageCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdCount += 1;
      }
      await logModAction('init_default_channels', '', '', `Created ${createdCount} default community channels`);
      setNotice(
        createdCount > 0
          ? `Initialized ${createdCount} default PRIME COMMUNITY channels.`
          : 'All 12 default channels already exist.'
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not initialize channels.');
    }
  };

  const handleSaveChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setNotice(null);
    const cleanSlug = slugify(chForm.slug || chForm.name).slice(0, 60);
    if (!chForm.name.trim() || !cleanSlug) {
      setError('Channel name and slug are required.');
      return;
    }
    const id = editingChannelId || cleanSlug;
    try {
      const payload = {
        slug: cleanSlug,
        name: chForm.name.trim().slice(0, 60),
        description: chForm.description.trim().slice(0, 400),
        category: chForm.category,
        order: Number(chForm.order) || 1,
        visibility: chForm.visibility,
        postingPolicy: chForm.postingPolicy,
        isDefault: editingChannelId ? Boolean(channels.find((c) => c.id === editingChannelId)?.isDefault) : false,
        messageCount: editingChannelId ? channels.find((c) => c.id === editingChannelId)?.messageCount || 0 : 0,
        updatedAt: serverTimestamp(),
      };
      if (editingChannelId) {
        await updateDoc(doc(db, 'communityChannels', id), payload);
        await logModAction('edit_channel', '', id, `Updated channel #${payload.name}`);
        setNotice(`Updated #${payload.name}.`);
      } else {
        await setDoc(doc(db, 'communityChannels', id), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logModAction('create_channel', '', id, `Created channel #${payload.name}`);
        setNotice(`Created #${payload.name}.`);
      }
      setEditingChannelId(null);
      setChForm({
        name: '',
        slug: '',
        description: '',
        category: 'General',
        order: channels.length + 2,
        visibility: 'public',
        postingPolicy: 'everyone',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save channel.');
    }
  };

  const handlePublishAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!isEditor || !user) return;
    setError(null);
    setNotice(null);
    try {
      const ref = await addDoc(collection(db, 'communityAnnouncements'), {
        title: annForm.title.trim().slice(0, 160),
        body: annForm.body.trim().slice(0, 5000),
        category: annForm.category.trim().slice(0, 60) || 'Official',
        imageUrl: annForm.imageUrl.trim().slice(0, 500),
        important: annForm.important,
        pinned: annForm.pinned,
        authorUid: user.uid,
        authorName: actorName.slice(0, 80),
        authorRole: staffRole || 'editor',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (annForm.notifyAll && members.length > 0) {
        const recipients = members.filter((m) => m.uid !== user.uid).slice(0, 50);
        await Promise.all(
          recipients.map((m) =>
            addDoc(collection(db, 'communityNotifications'), {
              userId: m.uid,
              actorUid: user.uid,
              type: 'announcement',
              title: (annForm.important ? 'Important: ' : '') + annForm.title.trim().slice(0, 100),
              message: annForm.body.trim().slice(0, 200),
              linkChannel: 'announcements',
              read: false,
              createdAt: serverTimestamp(),
            }).catch(() => {})
          )
        );
      }

      await logModAction('publish_announcement', '', ref.id, annForm.title.trim());
      setAnnForm({
        title: '',
        body: '',
        category: 'Official',
        imageUrl: '',
        important: false,
        pinned: false,
        notifyAll: false,
      });
      setNotice('Official announcement published.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish announcement.');
    }
  };

  const toggleAnnouncementPin = async (a: CommunityAnnouncement) => {
    if (!isEditor) return;
    await updateDoc(doc(db, 'communityAnnouncements', a.id), {
      pinned: !a.pinned,
      updatedAt: serverTimestamp(),
    });
    await logModAction(a.pinned ? 'unpin_announcement' : 'pin_announcement', '', a.id, a.title);
    await loadData();
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!isEditor || !user) return;
    setError(null);
    setNotice(null);
    try {
      const ref = await addDoc(collection(db, 'communityEvents'), {
        title: evForm.title.trim().slice(0, 160),
        description: evForm.description.trim().slice(0, 3000),
        category: evForm.category.trim().slice(0, 60) || 'Community',
        eventDate: evForm.eventDate.trim().slice(0, 80),
        locationOrUrl: evForm.locationOrUrl.trim().slice(0, 300),
        status: evForm.status,
        maxAttendees: Number(evForm.maxAttendees) || 0,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logModAction('create_event', '', ref.id, evForm.title.trim());
      setEvForm({
        title: '',
        description: '',
        category: 'Community',
        eventDate: '',
        locationOrUrl: '',
        status: 'upcoming',
        maxAttendees: 0,
      });
      setNotice('Community event created.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create event.');
    }
  };

  const handleCreatePoll = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setNotice(null);
    const lines = pollForm.optionsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (lines.length < 2) {
      setError('Provide at least 2 poll options (one per line).');
      return;
    }
    try {
      const options = lines.map((label, idx) => ({
        id: `opt_${idx + 1}`,
        label: label.slice(0, 100),
      }));
      const ref = await addDoc(collection(db, 'communityPolls'), {
        question: pollForm.question.trim().slice(0, 240),
        description: pollForm.description.trim().slice(0, 600),
        options,
        status: 'open',
        authorUid: user.uid,
        authorName: actorName.slice(0, 80),
        endsAt: pollForm.endsAt.trim().slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logModAction('create_poll', '', ref.id, pollForm.question.trim());
      setPollForm({ question: '', description: '', optionsText: 'Option 1\nOption 2', endsAt: '' });
      setNotice('Community poll created.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create poll.');
    }
  };

  const togglePollStatus = async (p: CommunityPoll) => {
    const next = p.status === 'open' ? 'closed' : 'open';
    await updateDoc(doc(db, 'communityPolls', p.id), {
      status: next,
      updatedAt: serverTimestamp(),
    });
    await logModAction(`poll_${next}`, '', p.id, p.question);
    await loadData();
  };

  const resolveReport = async (r: CommunityReport, status: CommunityReport['status']) => {
    if (!isModerator || !user) return;
    setError(null);
    setNotice(null);
    try {
      await updateDoc(doc(db, 'communityReports', r.id), {
        status,
        resolutionNote: (reportNote[r.id] || '').trim().slice(0, 400),
        resolvedBy: actorName,
        updatedAt: serverTimestamp(),
      });
      await logModAction(`report_${status}`, r.targetAuthorUid || '', r.id, reportNote[r.id] || r.reason);
      if (r.reporterUid) {
        await addDoc(collection(db, 'communityNotifications'), {
          userId: r.reporterUid,
          actorUid: user.uid,
          type: 'moderation',
          title: 'Report Updated',
          message: `Your report (${r.reason}) is now marked as ${status}.`,
          linkChannel: r.channelId || '',
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      setNotice(`Report marked ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update report.');
    }
  };

  const moderateRemoveMessage = async (r: CommunityReport) => {
    if (!isModerator || !r.channelId || r.targetType !== 'message') return;
    try {
      await updateDoc(doc(db, 'communityChannels', r.channelId, 'messages', r.targetId), {
        deleted: true,
        content: '[Message removed by moderator]',
        attachmentUrl: '',
        updatedAt: serverTimestamp(),
      });
      await logModAction('remove_message', r.targetAuthorUid || '', r.targetId, r.reason);
      setNotice('Reported message removed.');
      await resolveReport(r, 'resolved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove message.');
    }
  };

  const applyMemberRestriction = async (
    targetUid: string,
    field: 'mutedUntil' | 'suspendedUntil',
    hours: number,
    reason = 'Moderation action'
  ) => {
    if (!isModerator || !user) return;
    setError(null);
    setNotice(null);
    try {
      const until = hours > 0 ? Timestamp.fromMillis(Date.now() + hours * 3600_000) : null;
      await updateDoc(doc(db, 'communityMembers', targetUid), {
        [field]: until,
        updatedAt: serverTimestamp(),
      });
      const label = field === 'mutedUntil' ? (hours > 0 ? `mute_${hours}h` : 'unmute') : (hours > 0 ? `suspend_${hours}h` : 'unsuspend');
      await logModAction(label, targetUid, '', reason, hours);
      await addDoc(collection(db, 'communityNotifications'), {
        userId: targetUid,
        actorUid: user.uid,
        type: 'moderation',
        title: 'Account Moderation Notice',
        message:
          hours > 0
            ? `Your account has been ${field === 'mutedUntil' ? 'muted' : 'temporarily suspended'} for ${hours} hour(s).`
            : `Your ${field === 'mutedUntil' ? 'mute' : 'suspension'} has been lifted.`,
        linkChannel: '',
        read: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
      setNotice(`Updated member status (${label}).`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update member restriction.');
    }
  };

  const toggleVerifiedMember = async (m: CommunityMember) => {
    if (!isAdmin) return;
    const next = !m.verifiedMember;
    const achievements = new Set(m.achievements || []);
    if (next) achievements.add('verified_member');
    else achievements.delete('verified_member');
    await updateDoc(doc(db, 'communityMembers', m.uid), {
      verifiedMember: next,
      role: m.role === 'member' && next ? 'verified_member' : m.role === 'verified_member' && !next ? 'member' : m.role,
      achievements: Array.from(achievements),
      updatedAt: serverTimestamp(),
    });
    await logModAction(next ? 'verify_member' : 'unverify_member', m.uid, '', m.displayName);
    setNotice(`${m.displayName} is now ${next ? 'verified' : 'unverified'}.`);
    await loadData();
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setNotice(null);
    try {
      await setDoc(doc(db, 'communitySettings', 'config'), {
        ...settingsForm,
        slowModeSeconds: Math.max(0, Math.min(300, Number(settingsForm.slowModeSeconds) || 0)),
        updatedAt: serverTimestamp(),
      });
      await logModAction('update_community_settings', '', 'config', 'Updated community guidelines and settings');
      setNotice('Community settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save community settings.');
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    try {
      await deleteDoc(doc(db, deleteTarget.col, deleteTarget.id));
      await logModAction('delete', '', deleteTarget.id, `Deleted ${deleteTarget.label} from ${deleteTarget.col}`);
      setNotice(`Deleted "${deleteTarget.label}".`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
      setDeleteTarget(null);
    }
  };

  const inputCls =
    'w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2 text-sm text-white outline-none';

  const tabs: Array<{ id: SubTab; label: string; icon: typeof Hash; show: boolean }> = [
    { id: 'channels', label: 'Channels', icon: Hash, show: isAdmin },
    { id: 'announcements', label: 'Announcements', icon: Megaphone, show: isEditor },
    { id: 'events', label: 'Events', icon: Calendar, show: isEditor },
    { id: 'polls', label: 'Polls', icon: BarChart3, show: true },
    { id: 'reports', label: `Reports (${reports.filter((r) => r.status === 'open').length})`, icon: Flag, show: isModerator },
    { id: 'members', label: 'Members & Badges', icon: Users, show: isModerator },
    { id: 'logs', label: 'Mod Logs', icon: ScrollText, show: isModerator },
    { id: 'settings', label: 'Settings', icon: Settings, show: isAdmin },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
            PRIME COMMUNITY Management
          </h2>
          <p className="text-xs text-[#A1A1AA]">
            Manage channels, official announcements, events, polls, moderation queue, verified members, and guidelines.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="px-3 py-1.5 bg-[#111114] border border-white/15 hover:border-[#FF1E32] text-xs text-white cursor-pointer"
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {notice && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/40 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="p-3 bg-[#FF1E32]/10 border border-[#FF1E32]/40 text-xs text-[#FF1E32]">
          {error}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {tabs
          .filter((t) => t.show)
          .map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border cursor-pointer transition-colors ${
                  subTab === t.id
                    ? 'bg-[#FF1E32] border-[#FF1E32] text-white'
                    : 'bg-[#111114] border-white/10 text-[#A1A1AA] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
      </div>

      {/* CHANNELS */}
      {subTab === 'channels' && isAdmin && (
        <div className="space-y-6">
          <div className="bg-[#111114] border border-white/10 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-white">Default 12-Channel Setup</p>
              <p className="text-xs text-[#A1A1AA]">
                Idempotently creates general, introductions, announcements, gaming-discussion, technology, ai-discussion, software-development, esports, help-and-support, suggestions, media-sharing, and off-topic.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void initializeDefaultChannels()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Initialize Default Channels
            </button>
          </div>

          <form onSubmit={handleSaveChannel} className="bg-[#111114] border border-white/10 p-6 space-y-4">
            <h3 className="text-sm font-semibold text-white">
              {editingChannelId ? `Edit Channel #${editingChannelId}` : 'Create Channel'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                required
                placeholder="Channel name (e.g. tournament-talk)"
                value={chForm.name}
                onChange={(e) => setChForm({ ...chForm, name: e.target.value })}
                className={inputCls}
              />
              <input
                placeholder="Slug (auto-generated if blank)"
                value={chForm.slug}
                disabled={Boolean(editingChannelId)}
                onChange={(e) => setChForm({ ...chForm, slug: e.target.value })}
                className={`${inputCls} disabled:opacity-60`}
              />
              <select
                value={chForm.category}
                onChange={(e) => setChForm({ ...chForm, category: e.target.value })}
                className={inputCls}
              >
                {COMMUNITY_CHANNEL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <input
              placeholder="Channel description"
              value={chForm.description}
              onChange={(e) => setChForm({ ...chForm, description: e.target.value })}
              className={inputCls}
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={chForm.visibility}
                onChange={(e) => setChForm({ ...chForm, visibility: e.target.value as CommunityVisibility })}
                className={inputCls}
              >
                <option value="public">Public (Visitors can read)</option>
                <option value="members">Members Only (Sign-in to read)</option>
              </select>
              <select
                value={chForm.postingPolicy}
                onChange={(e) => setChForm({ ...chForm, postingPolicy: e.target.value as CommunityPostingPolicy })}
                className={inputCls}
              >
                <option value="everyone">Posting: All Members</option>
                <option value="verified">Posting: Verified Members &amp; Staff</option>
                <option value="staff">Posting: Staff Only (Owner/Admin/Editor)</option>
              </select>
              <input
                type="number"
                placeholder="Order"
                value={chForm.order}
                onChange={(e) => setChForm({ ...chForm, order: Number(e.target.value) })}
                className={inputCls}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {editingChannelId ? 'Save Changes' : 'Create Channel'}
              </button>
              {editingChannelId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingChannelId(null);
                    setChForm({ name: '', slug: '', description: '', category: 'General', order: channels.length + 1, visibility: 'public', postingPolicy: 'everyone' });
                  }}
                  className="px-4 py-2 border border-white/15 text-xs text-white cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="bg-[#111114] border border-white/10 divide-y divide-white/10">
            {channels.length === 0 ? (
              <p className="p-5 text-sm text-[#A1A1AA]">No channels yet. Click &quot;Initialize Default Channels&quot; above to create the 12 core channels.</p>
            ) : (
              channels.map((ch) => (
                <div key={ch.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">
                      #{ch.name}{' '}
                      <span className="text-[11px] text-[#A1A1AA] font-normal">
                        · {ch.category} · {ch.visibility} · post: {ch.postingPolicy}
                      </span>
                    </p>
                    <p className="text-xs text-[#A1A1AA]">{ch.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingChannelId(ch.id);
                        setChForm({
                          name: ch.name,
                          slug: ch.slug,
                          description: ch.description,
                          category: ch.category,
                          order: ch.order,
                          visibility: ch.visibility,
                          postingPolicy: ch.postingPolicy,
                        });
                      }}
                      className="px-2.5 py-1 border border-white/15 text-xs text-white hover:border-[#FF1E32] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ col: 'communityChannels', id: ch.id, label: `#${ch.name}` })}
                      className="p-1.5 text-[#FF1E32] hover:bg-[#FF1E32]/10 cursor-pointer"
                      aria-label={`Delete ${ch.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ANNOUNCEMENTS */}
      {subTab === 'announcements' && isEditor && (
        <div className="space-y-6">
          <form onSubmit={handlePublishAnnouncement} className="bg-[#111114] border border-white/10 p-6 space-y-4">
            <h3 className="text-sm font-semibold text-white">Publish Official Announcement</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                placeholder="Announcement Title"
                value={annForm.title}
                onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                className={inputCls}
              />
              <input
                placeholder="Category (e.g. Official, Esports, Platform)"
                value={annForm.category}
                onChange={(e) => setAnnForm({ ...annForm, category: e.target.value })}
                className={inputCls}
              />
            </div>
            <textarea
              required
              rows={4}
              placeholder="Announcement description..."
              value={annForm.body}
              onChange={(e) => setAnnForm({ ...annForm, body: e.target.value })}
              className={inputCls}
            />
            <input
              placeholder="Optional Image URL (https://...)"
              value={annForm.imageUrl}
              onChange={(e) => setAnnForm({ ...annForm, imageUrl: e.target.value })}
              className={inputCls}
            />
            <div className="flex flex-wrap gap-5 text-xs text-[#A1A1AA]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={annForm.important} onChange={(e) => setAnnForm({ ...annForm, important: e.target.checked })} />
                Important badge
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={annForm.pinned} onChange={(e) => setAnnForm({ ...annForm, pinned: e.target.checked })} />
                Pin announcement
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={annForm.notifyAll} onChange={(e) => setAnnForm({ ...annForm, notifyAll: e.target.checked })} />
                Notify community members
              </label>
            </div>
            <button type="submit" className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold cursor-pointer">
              Publish Announcement
            </button>
          </form>

          <div className="bg-[#111114] border border-white/10 divide-y divide-white/10">
            {announcements.length === 0 ? (
              <p className="p-5 text-sm text-[#A1A1AA]">No official announcements published yet.</p>
            ) : (
              announcements.map((a) => (
                <div key={a.id} className="p-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {a.important ? '⚠ ' : ''}{a.pinned ? '📌 ' : ''}{a.title}
                    </p>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      {a.category} · {a.authorName} · {formatTimestamp(a.createdAt)}
                    </p>
                    <p className="text-xs text-white/80 mt-1 line-clamp-2">{a.body}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleAnnouncementPin(a)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 border border-white/15 text-xs text-white hover:border-[#FF1E32] cursor-pointer"
                    >
                      <Pin className="w-3 h-3" /> {a.pinned ? 'Unpin' : 'Pin'}
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ col: 'communityAnnouncements', id: a.id, label: a.title })}
                        className="p-1.5 text-[#FF1E32] hover:bg-[#FF1E32]/10 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* EVENTS */}
      {subTab === 'events' && isEditor && (
        <div className="space-y-6">
          <form onSubmit={handleCreateEvent} className="bg-[#111114] border border-white/10 p-6 space-y-4">
            <h3 className="text-sm font-semibold text-white">Create Community Event</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required placeholder="Event Title" value={evForm.title} onChange={(e) => setEvForm({ ...evForm, title: e.target.value })} className={inputCls} />
              <input required placeholder="Date / Time (e.g. Jan 15, 2027 · 18:00 UTC)" value={evForm.eventDate} onChange={(e) => setEvForm({ ...evForm, eventDate: e.target.value })} className={inputCls} />
            </div>
            <textarea required rows={3} placeholder="Event description..." value={evForm.description} onChange={(e) => setEvForm({ ...evForm, description: e.target.value })} className={inputCls} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input placeholder="Category" value={evForm.category} onChange={(e) => setEvForm({ ...evForm, category: e.target.value })} className={inputCls} />
              <input placeholder="Location or URL" value={evForm.locationOrUrl} onChange={(e) => setEvForm({ ...evForm, locationOrUrl: e.target.value })} className={inputCls} />
              <select value={evForm.status} onChange={(e) => setEvForm({ ...evForm, status: e.target.value as CommunityEvent['status'] })} className={inputCls}>
                <option value="upcoming">Upcoming</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <button type="submit" className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold cursor-pointer">
              Create Event
            </button>
          </form>

          <div className="bg-[#111114] border border-white/10 divide-y divide-white/10">
            {events.length === 0 ? (
              <p className="p-5 text-sm text-[#A1A1AA]">No community events scheduled yet.</p>
            ) : (
              events.map((ev) => (
                <div key={ev.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{ev.title}</p>
                    <p className="text-xs text-[#A1A1AA]">{ev.eventDate} · {ev.status}</p>
                  </div>
                  {isAdmin && (
                    <button type="button" onClick={() => setDeleteTarget({ col: 'communityEvents', id: ev.id, label: ev.title })} className="p-1.5 text-[#FF1E32] hover:bg-[#FF1E32]/10 cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* POLLS */}
      {subTab === 'polls' && (
        <div className="space-y-6">
          <form onSubmit={handleCreatePoll} className="bg-[#111114] border border-white/10 p-6 space-y-4">
            <h3 className="text-sm font-semibold text-white">Create Poll</h3>
            <input required placeholder="Poll Question" value={pollForm.question} onChange={(e) => setPollForm({ ...pollForm, question: e.target.value })} className={inputCls} />
            <input placeholder="Optional context / description" value={pollForm.description} onChange={(e) => setPollForm({ ...pollForm, description: e.target.value })} className={inputCls} />
            <textarea required rows={4} placeholder="One option per line (2–8 options)" value={pollForm.optionsText} onChange={(e) => setPollForm({ ...pollForm, optionsText: e.target.value })} className={inputCls} />
            <input placeholder="Optional closing label (e.g. Jan 20, 2027)" value={pollForm.endsAt} onChange={(e) => setPollForm({ ...pollForm, endsAt: e.target.value })} className={inputCls} />
            <button type="submit" className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold cursor-pointer">
              Publish Poll
            </button>
          </form>

          <div className="bg-[#111114] border border-white/10 divide-y divide-white/10">
            {polls.length === 0 ? (
              <p className="p-5 text-sm text-[#A1A1AA]">No polls created yet.</p>
            ) : (
              polls.map((p) => (
                <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{p.question}</p>
                    <p className="text-xs text-[#A1A1AA]">{p.options.length} options · Status: {p.status}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => void togglePollStatus(p)} className="px-2.5 py-1 border border-white/15 text-xs text-white cursor-pointer">
                      {p.status === 'open' ? 'Close Poll' : 'Reopen'}
                    </button>
                    {isAdmin && (
                      <button type="button" onClick={() => setDeleteTarget({ col: 'communityPolls', id: p.id, label: p.question })} className="p-1.5 text-[#FF1E32] hover:bg-[#FF1E32]/10 cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MODERATION REPORTS */}
      {subTab === 'reports' && isModerator && (
        <div className="bg-[#111114] border border-white/10 divide-y divide-white/10">
          {reports.length === 0 ? (
            <p className="p-6 text-sm text-[#A1A1AA]">Moderation queue is clear. No reports submitted.</p>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {r.targetType.toUpperCase()} Report: {r.reason}{' '}
                      <span className="text-xs font-normal text-[#A1A1AA]">({r.status})</span>
                    </p>
                    <p className="text-xs text-[#A1A1AA]">
                      Reported by {r.reporterName} · {formatTimestamp(r.createdAt)}
                      {r.channelId ? ` · #${r.channelId}` : ''}
                    </p>
                    {r.targetSnippet && (
                      <p className="mt-2 p-2.5 bg-[#050505] border border-white/10 text-xs text-white/85">
                        &ldquo;{r.targetSnippet}&rdquo;
                      </p>
                    )}
                    {r.details && <p className="mt-1 text-xs text-[#A1A1AA]">{r.details}</p>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <input
                    placeholder="Resolution note..."
                    value={reportNote[r.id] || r.resolutionNote || ''}
                    onChange={(e) => setReportNote({ ...reportNote, [r.id]: e.target.value })}
                    className="flex-1 min-w-[180px] bg-[#050505] border border-white/15 px-3 py-1.5 text-xs text-white outline-none"
                  />
                  {r.targetType === 'message' && r.channelId && (
                    <button type="button" onClick={() => void moderateRemoveMessage(r)} className="px-3 py-1.5 bg-[#FF1E32] text-white text-xs font-semibold cursor-pointer">
                      Remove Message
                    </button>
                  )}
                  {r.targetAuthorUid && (
                    <button type="button" onClick={() => void applyMemberRestriction(r.targetAuthorUid!, 'mutedUntil', 24, r.reason)} className="px-3 py-1.5 border border-amber-500/40 text-amber-300 text-xs cursor-pointer">
                      Mute 24h
                    </button>
                  )}
                  <button type="button" onClick={() => void resolveReport(r, 'resolved')} className="px-3 py-1.5 border border-emerald-500/40 text-emerald-300 text-xs cursor-pointer">
                    Resolve
                  </button>
                  <button type="button" onClick={() => void resolveReport(r, 'dismissed')} className="px-3 py-1.5 border border-white/15 text-[#A1A1AA] text-xs cursor-pointer">
                    Dismiss
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MEMBERS & BADGES */}
      {subTab === 'members' && isModerator && (
        <div className="bg-[#111114] border border-white/10 divide-y divide-white/10">
          {members.length === 0 ? (
            <p className="p-6 text-sm text-[#A1A1AA]">No community member profiles created yet.</p>
          ) : (
            members.map((m) => {
              const muted = isFutureTimestamp(m.mutedUntil);
              const suspended = isFutureTimestamp(m.suspendedUntil);
              return (
                <div key={m.uid} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-white">{m.displayName}</p>
                      <span className={`text-[11px] px-2 py-0.5 border ${getRoleBadgeClass(m.role)}`}>
                        {formatRoleLabel(m.role)}
                      </span>
                      {muted && <span className="text-[11px] px-2 py-0.5 bg-amber-500/15 text-amber-300 border border-amber-500/30">Muted</span>}
                      {suspended && <span className="text-[11px] px-2 py-0.5 bg-[#FF1E32]/15 text-[#FF1E32] border border-[#FF1E32]/30">Suspended</span>}
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      {m.messageCount || 0} messages · Badges: {(m.achievements || []).map((a) => COMMUNITY_ACHIEVEMENTS[a]?.label || a).join(', ') || 'None'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => void toggleVerifiedMember(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-emerald-500/40 text-emerald-300 text-xs cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" /> {m.verifiedMember ? 'Unverify' : 'Verify'}
                      </button>
                    )}
                    {m.uid !== user?.uid && (m.role !== 'owner' || isOwner) && (
                      <>
                        <button
                          type="button"
                          onClick={() => void applyMemberRestriction(m.uid, 'mutedUntil', muted ? 0 : 24)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-amber-500/40 text-amber-300 text-xs cursor-pointer"
                        >
                          <VolumeX className="w-3.5 h-3.5" /> {muted ? 'Unmute' : 'Mute 24h'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void applyMemberRestriction(m.uid, 'suspendedUntil', suspended ? 0 : 72)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#FF1E32]/40 text-[#FF1E32] text-xs cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" /> {suspended ? 'Lift Suspension' : 'Suspend 72h'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* MODERATION LOGS */}
      {subTab === 'logs' && isModerator && (
        <div className="bg-[#111114] border border-white/10 divide-y divide-white/10">
          {modLogs.length === 0 ? (
            <p className="p-6 text-sm text-[#A1A1AA]">No moderation actions recorded yet.</p>
          ) : (
            modLogs.map((log) => (
              <div key={log.id} className="p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">{log.action}</span>
                  <span className="text-[#A1A1AA]">{formatTimestamp(log.createdAt)}</span>
                </div>
                <p className="text-[#A1A1AA] mt-0.5">
                  By {log.actorName} {log.reason ? `— ${log.reason}` : ''}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* SETTINGS */}
      {subTab === 'settings' && isAdmin && (
        <form onSubmit={handleSaveSettings} className="bg-[#111114] border border-white/10 p-6 space-y-4">
          <h3 className="text-sm font-semibold text-white">Community Settings &amp; Guidelines</h3>
          <input
            placeholder="Welcome Heading"
            value={settingsForm.welcomeHeading || ''}
            onChange={(e) => setSettingsForm({ ...settingsForm, welcomeHeading: e.target.value })}
            className={inputCls}
          />
          <textarea
            rows={2}
            placeholder="Welcome Message"
            value={settingsForm.welcomeMessage || ''}
            onChange={(e) => setSettingsForm({ ...settingsForm, welcomeMessage: e.target.value })}
            className={inputCls}
          />
          <textarea
            rows={8}
            placeholder="Community Guidelines"
            value={settingsForm.guidelines || ''}
            onChange={(e) => setSettingsForm({ ...settingsForm, guidelines: e.target.value })}
            className={inputCls}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <label className="text-xs text-[#A1A1AA] space-y-1 block">
              <span>Slow Mode (seconds between messages, 0 = off)</span>
              <input
                type="number"
                min={0}
                max={300}
                value={settingsForm.slowModeSeconds || 0}
                onChange={(e) => setSettingsForm({ ...settingsForm, slowModeSeconds: Number(e.target.value) })}
                className={inputCls}
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer pt-4">
              <input
                type="checkbox"
                checked={settingsForm.allowAttachments !== false}
                onChange={(e) => setSettingsForm({ ...settingsForm, allowAttachments: e.target.checked })}
              />
              Allow validated image attachments (max 2 MB)
            </label>
          </div>
          <button type="submit" className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold cursor-pointer">
            Save Community Settings
          </button>
        </form>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Confirm Deletion"
        description={`Permanently delete "${deleteTarget?.label || ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void handleDeleteConfirmed()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
