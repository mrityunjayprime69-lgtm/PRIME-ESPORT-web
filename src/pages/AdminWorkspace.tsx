import { useEffect, useState, useCallback, FormEvent } from 'react';
import {
  collection,
  doc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  limit,
  query,
  serverTimestamp,
} from 'firebase/firestore';
import {
  LayoutDashboard,
  FolderKanban,
  Briefcase,
  Cpu,
  Trophy,
  Newspaper,
  Handshake,
  Users,
  Mail,
  LifeBuoy,
  UserCog,
  Settings,
  Languages,
  ScrollText,
  Trash2,
  Plus,
  Send,
  ArrowLeft,
  Shield,
  RefreshCw,
  MessageSquare,
} from 'lucide-react';
import {
  db,
  formatTimestamp,
  OperationType,
  handleFirestoreError,
} from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { slugify } from '../lib/constants';
import { SUPPORTED_LANGUAGES, BASE_EN } from '../lib/i18n';
import {
  ProjectItem,
  ServiceItem,
  TechnologyItem,
  NewsPost,
  PartnerItem,
  CompanyTeamMember,
  TournamentItem,
  EsportsTeam,
  CompetitionItem,
  RegistrationItem,
  ContactMessage,
  SupportTicket,
  UserProfile,
  AuditLog,
  ContentStatus,
  EventStatus,
  StaffRole,
} from '../lib/types';
import { ConfirmModal } from '../components/ConfirmModal';
import { PrimeWordmark } from '../components/BrandLogo';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { CommunityAdminPanel } from '../components/CommunityAdminPanel';

type AdminTab =
  | 'overview'
  | 'gmail'
  | 'projects'
  | 'services'
  | 'technology'
  | 'esports'
  | 'community'
  | 'registrations'
  | 'news'
  | 'partners'
  | 'team'
  | 'messages'
  | 'tickets'
  | 'users'
  | 'translations'
  | 'settings'
  | 'audit';

interface GmailSummary {
  id: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  unread: boolean;
}

export function AdminWorkspace({ standalone = false }: { standalone?: boolean }) {
  const {
    user,
    authReady,
    authError,
    isStaff,
    isOwner,
    isAdmin,
    staffRole,
    gmailToken,
    signInGoogle,
    connectGmail,
    disconnectGmail,
    siteSettings,
    refreshSiteSettings,
    configStatus,
    navigate,
  } = useApp();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    col: string;
    id: string;
    label: string;
  } | null>(null);

  // Collections
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [techItems, setTechItems] = useState<TechnologyItem[]>([]);
  const [news, setNews] = useState<NewsPost[]>([]);
  const [partners, setPartners] = useState<PartnerItem[]>([]);
  const [companyTeam, setCompanyTeam] = useState<CompanyTeamMember[]>([]);
  const [tournaments, setTournaments] = useState<TournamentItem[]>([]);
  const [esportsTeams, setEsportsTeams] = useState<EsportsTeam[]>([]);
  const [competitions, setCompetitions] = useState<CompetitionItem[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationItem[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Gmail state
  const [gmailMessages, setGmailMessages] = useState<GmailSummary[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [mailTo, setMailTo] = useState('');
  const [mailSubject, setMailSubject] = useState('');
  const [mailBody, setMailBody] = useState('');
  const [confirmSendEmail, setConfirmSendEmail] = useState(false);

  // Simple creation forms
  const [projForm, setProjForm] = useState({ title: '', category: 'Software', summary: '', description: '', imageUrl: '', externalUrl: '', status: 'draft' as ContentStatus });
  const [svcForm, setSvcForm] = useState({ title: '', category: 'Development', summary: '', description: '', order: 1, status: 'draft' as ContentStatus });
  const [techForm, setTechForm] = useState({ title: '', area: 'Engineering', summary: '', description: '', order: 1, status: 'draft' as ContentStatus });
  const [newsForm, setNewsForm] = useState({ title: '', category: 'Announcement', summary: '', content: '', imageUrl: '', status: 'draft' as ContentStatus });
  const [partnerForm, setPartnerForm] = useState({ name: '', description: '', logoUrl: '', websiteUrl: '', verified: false, order: 1, status: 'draft' as ContentStatus });
  const [memberForm, setMemberForm] = useState({ name: '', role: '', bio: '', imageUrl: '', order: 1, status: 'draft' as ContentStatus });
  const [tournForm, setTournForm] = useState({ title: '', gameTitle: '', description: '', rules: '', eligibility: '', openDate: '', closeDate: '', status: 'draft' as EventStatus });
  const [teamForm, setTeamForm] = useState({ name: '', gameCategory: '', description: '', managerName: '', status: 'active' as EsportsTeam['status'] });
  const [compForm, setCompForm] = useState({ title: '', gameTitle: '', description: '', format: '', standingsNote: '', status: 'draft' as EventStatus });

  // Translation override editor
  const [transLang, setTransLang] = useState('en');
  const [transKey, setTransKey] = useState('hero.heading');
  const [transValue, setTransValue] = useState('');

  // Settings form
  const [settingsForm, setSettingsForm] = useState({
    heroHeading: '',
    heroSubtitle: '',
    aboutIntro: '',
    aboutMission: '',
    aboutVision: '',
    aboutHistory: '',
    contactEmail: '',
    discordUrl: '',
    socialYoutube: '',
    socialX: '',
    socialInstagram: '',
    socialGithub: '',
    privacyPolicyDraft: '',
    termsDraft: '',
    cookiePolicyDraft: '',
    accountDeletionDraft: '',
    esportsRulesDraft: '',
  });

  useEffect(() => {
    setSettingsForm({
      heroHeading: siteSettings.heroHeading || '',
      heroSubtitle: siteSettings.heroSubtitle || '',
      aboutIntro: siteSettings.aboutIntro || '',
      aboutMission: siteSettings.aboutMission || '',
      aboutVision: siteSettings.aboutVision || '',
      aboutHistory: siteSettings.aboutHistory || '',
      contactEmail: siteSettings.contactEmail || '',
      discordUrl: siteSettings.discordUrl || '',
      socialYoutube: siteSettings.socialYoutube || '',
      socialX: siteSettings.socialX || '',
      socialInstagram: siteSettings.socialInstagram || '',
      socialGithub: siteSettings.socialGithub || '',
      privacyPolicyDraft: siteSettings.privacyPolicyDraft || '',
      termsDraft: siteSettings.termsDraft || '',
      cookiePolicyDraft: siteSettings.cookiePolicyDraft || '',
      accountDeletionDraft: siteSettings.accountDeletionDraft || '',
      esportsRulesDraft: siteSettings.esportsRulesDraft || '',
    });
  }, [siteSettings]);

  const writeAudit = async (action: string, resourceType: string, resourceId: string, summary: string) => {
    if (!user) return;
    try {
      await addDoc(collection(db, 'auditLogs'), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action,
        resourceType,
        resourceId,
        summary: summary.slice(0, 500),
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-blocking audit log
    }
  };

  const loadAll = useCallback(async () => {
    if (!user || !isStaff) return;
    const results = await Promise.allSettled([
      getDocs(query(collection(db, 'projects'), limit(50))),
      getDocs(query(collection(db, 'services'), limit(50))),
      getDocs(query(collection(db, 'technologyItems'), limit(50))),
      getDocs(query(collection(db, 'newsPosts'), limit(50))),
      getDocs(query(collection(db, 'partners'), limit(50))),
      getDocs(query(collection(db, 'companyTeam'), limit(50))),
      getDocs(query(collection(db, 'tournaments'), limit(50))),
      getDocs(query(collection(db, 'esportsTeams'), limit(50))),
      getDocs(query(collection(db, 'competitions'), limit(50))),
      getDocs(query(collection(db, 'registrations'), limit(100))),
      getDocs(query(collection(db, 'contactMessages'), limit(100))),
      getDocs(query(collection(db, 'supportTickets'), limit(100))),
      getDocs(query(collection(db, 'users'), limit(100))),
      getDocs(query(collection(db, 'auditLogs'), limit(100))),
    ]);

    const unpack = <T,>(idx: number): T[] => {
      const r = results[idx];
      if (r.status !== 'fulfilled') return [];
      return r.value.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as T[];
    };

    setProjects(unpack(0));
    setServices(unpack(1));
    setTechItems(unpack(2));
    setNews(unpack(3));
    setPartners(unpack(4));
    setCompanyTeam(unpack(5));
    setTournaments(unpack(6));
    setEsportsTeams(unpack(7));
    setCompetitions(unpack(8));
    setRegistrations(unpack(9));
    setMessages(unpack(10));
    setTickets(unpack(11));
    setUsers(results[12].status === 'fulfilled' ? results[12].value.docs.map((d) => d.data() as UserProfile) : []);
    setAuditLogs(unpack(13));
  }, [user, isStaff]);

  useEffect(() => {
    if (authReady && user && isStaff) {
      void loadAll();
    }
  }, [authReady, user, isStaff, loadAll]);

  const handleConnectGmail = async () => {
    setError(null);
    setNotice(null);
    setGmailLoading(true);
    try {
      await connectGmail();
      setNotice('Gmail Workspace connected for this session (in-memory only).');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to connect Gmail Workspace.');
    } finally {
      setGmailLoading(false);
    }
  };

  const fetchGmail = async () => {
    if (!gmailToken) {
      setError('Click "Connect Gmail" to grant optional Gmail access for this admin session.');
      return;
    }
    setGmailLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/gmail/messages', {
        headers: { Authorization: `Bearer ${gmailToken}` },
      });
      const data = (await res.json()) as { messages?: GmailSummary[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not load Gmail messages.');
      setGmailMessages(data.messages || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch Gmail inbox.');
    } finally {
      setGmailLoading(false);
    }
  };

  const executeSendEmail = async () => {
    setConfirmSendEmail(false);
    if (!gmailToken) {
      setError('Gmail authorization is required before sending email.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/gmail/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gmailToken}`,
        },
        body: JSON.stringify({ to: mailTo, subject: mailSubject, body: mailBody }),
      });
      const data = (await res.json()) as { error?: string; sent?: boolean };
      if (!res.ok) throw new Error(data.error || 'Email could not be sent.');
      setNotice(`Email sent to ${mailTo}.`);
      setMailTo('');
      setMailSubject('');
      setMailBody('');
      await writeAudit('send_email', 'gmail', 'outgoing', `Sent email to ${mailTo}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send email.');
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteConfirm) return;
    setError(null);
    setNotice(null);
    try {
      await deleteDoc(doc(db, deleteConfirm.col, deleteConfirm.id));
      await writeAudit('delete', deleteConfirm.col, deleteConfirm.id, `Deleted ${deleteConfirm.label}`);
      setNotice(`Deleted "${deleteConfirm.label}".`);
      setDeleteConfirm(null);
      await loadAll();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `${deleteConfirm.col}/${deleteConfirm.id}`);
      } catch {
        setError('Delete permission denied or operation failed.');
      }
      setDeleteConfirm(null);
    }
  };

  const createItem = async (colName: string, payload: Record<string, unknown>, label: string) => {
    setError(null);
    setNotice(null);
    try {
      const ref = await addDoc(collection(db, colName), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit('create', colName, ref.id, `Created ${label}`);
      setNotice(`Created "${label}".`);
      await loadAll();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, colName);
      } catch {
        setError(`Could not save to ${colName}. Verify your role permissions and input lengths.`);
      }
    }
  };

  const updateItemStatus = async (colName: string, id: string, status: string, label: string) => {
    setError(null);
    try {
      const data: Record<string, unknown> = { status };
      if (colName !== 'contactMessages') data.updatedAt = serverTimestamp();
      await updateDoc(doc(db, colName, id), data);
      await writeAudit('update_status', colName, id, `Set ${label} status to ${status}`);
      setNotice(`Updated "${label}" to ${status}.`);
      await loadAll();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `${colName}/${id}`);
      } catch {
        setError('Could not update status.');
      }
    }
  };

  const handleAssignRole = async (targetUser: UserProfile, role: StaffRole | 'user') => {
    if (!isOwner) {
      setError('Only the Owner can assign or modify staff roles.');
      return;
    }
    setError(null);
    try {
      if (role === 'user') {
        await deleteDoc(doc(db, 'admins', targetUser.uid));
      } else {
        await setDoc(doc(db, 'admins', targetUser.uid), {
          uid: targetUser.uid,
          email: targetUser.email,
          role,
          assignedBy: user?.uid || '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await updateDoc(doc(db, 'users', targetUser.uid), {
        role,
        updatedAt: serverTimestamp(),
      });
      await writeAudit('assign_role', 'admins', targetUser.uid, `Assigned ${role} to ${targetUser.email}`);
      setNotice(`Updated role for ${targetUser.email} to ${role}.`);
      await loadAll();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `admins/${targetUser.uid}`);
      } catch {
        setError('Role assignment failed. Verify Owner permissions.');
      }
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await setDoc(doc(db, 'siteSettings', 'public'), {
        ...settingsForm,
        updatedAt: serverTimestamp(),
      });
      await writeAudit('update_settings', 'siteSettings', 'public', 'Updated public website settings and policy drafts');
      await refreshSiteSettings();
      setNotice('Website settings saved.');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, 'siteSettings/public');
      } catch {
        setError('Could not save website settings.');
      }
    }
  };

  const handleSaveTranslation = async (e: FormEvent) => {
    e.preventDefault();
    if (!transKey.trim() || !transValue.trim()) return;
    setError(null);
    try {
      const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === transLang);
      await setDoc(
        doc(db, 'translations', transLang),
        {
          code: transLang,
          label: langMeta?.label || transLang,
          strings: { [transKey.trim()]: transValue.trim() },
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setNotice(`Saved override for [${transLang}] ${transKey}.`);
      setTransValue('');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `translations/${transLang}`);
      } catch {
        setError('Could not save translation override.');
      }
    }
  };

  // Auth / Authorization gate
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#050505] flex items-center justify-center text-sm text-[#A1A1AA]">
        Verifying permissions...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[80vh] bg-[#050505] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#111114] border border-white/15 p-8 chamfer-card text-center space-y-5">
          {standalone && <PrimeWordmark className="mx-auto justify-center" />}
          <h1 className="text-3xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
            {standalone ? 'Control Panel Sign In' : 'Admin Authentication'}
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            This management area enforces server-side role verification. Sign in with an authorized account.
          </p>
          <GoogleSignInButton
            onClick={() => {
              void signInGoogle('auto').catch(() => {});
            }}
            className="w-full justify-center"
          />
          {authError && (
            <p role="alert" className="text-xs text-[#FF1E32] leading-relaxed">
              {authError}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return (
      <div className="min-h-[75vh] bg-[#050505] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#111114] border border-[#FF1E32]/40 p-8 chamfer-card text-center space-y-4">
          <Shield className="w-10 h-10 text-[#FF1E32] mx-auto" />
          <h1 className="text-2xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
            Access Denied
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            Your account ({user.email}) does not currently have administrative permissions. Contact the Owner if you believe this is an error.
          </p>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  const sidebarItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'gmail', label: 'Gmail Workspace', icon: Mail },
    { id: 'projects', label: 'Projects CMS', icon: FolderKanban },
    { id: 'services', label: 'Services CMS', icon: Briefcase },
    { id: 'technology', label: 'Technology CMS', icon: Cpu },
    { id: 'esports', label: 'Esports Division', icon: Trophy },
    { id: 'community', label: 'PRIME COMMUNITY', icon: MessageSquare },
    { id: 'registrations', label: 'Registrations', icon: Trophy },
    { id: 'news', label: 'News & Updates', icon: Newspaper },
    { id: 'partners', label: 'Partners', icon: Handshake },
    { id: 'team', label: 'Company Team', icon: Users },
    { id: 'messages', label: 'Contact Messages', icon: Mail },
    { id: 'tickets', label: 'Support Tickets', icon: LifeBuoy },
    { id: 'users', label: 'Users & Roles', icon: UserCog },
    { id: 'translations', label: 'Translations', icon: Languages },
    { id: 'settings', label: 'Site Settings', icon: Settings },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText },
  ];

  const inputCls = 'w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2 text-sm text-white outline-none';

  return (
    <div className={standalone ? 'min-h-screen bg-[#050505] text-white flex flex-col' : 'bg-[#050505] text-white'}>
      {standalone && (
        <header className="h-16 bg-[#0B0B0D] border-b border-white/10 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <PrimeWordmark compact />
            <span className="hidden sm:inline text-xs text-[#A1A1AA] border-s border-white/15 ps-4">
              Control Panel · {staffRole?.toUpperCase()}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
            >
              Switch to /admin
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-white hover:text-[#FF1E32] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Public Site
            </button>
          </div>
        </header>
      )}

      <div className="mx-auto max-w-[1440px] w-full px-4 sm:px-6 lg:px-8 py-8 flex-1">
        {!standalone && (
          <div className="mb-6 pb-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#FF1E32] mb-1">
                Admin Dashboard · Role: {staffRole}
              </p>
              <h1 className="text-3xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
                PRIME ESPORT Management
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {isOwner && (
                <button
                  type="button"
                  onClick={() => navigate('/admin/roles')}
                  className="px-3.5 py-2 bg-[#111114] border border-[#FF1E32]/60 hover:bg-[#FF1E32] text-xs font-semibold text-white cursor-pointer"
                >
                  Role Management
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/tournaments')}
                className="px-3.5 py-2 bg-[#111114] border border-white/15 hover:border-[#FF1E32] text-xs font-semibold text-white cursor-pointer"
              >
                Tournaments
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#111114] border border-white/15 hover:border-[#FF1E32] text-xs font-medium text-white cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Refresh Data
              </button>
              <button
                type="button"
                onClick={() => navigate('/control-panel')}
                className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-xs font-semibold text-white chamfer-sm cursor-pointer"
              >
                Open Control Panel
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div className="mb-5 bg-emerald-500/10 border border-emerald-500/30 px-4 py-3 text-sm text-emerald-300">
            {notice}
          </div>
        )}
        {error && (
          <div className="mb-5 bg-[#FF1E32]/10 border border-[#FF1E32]/40 px-4 py-3 text-sm text-[#FF1E32]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7">
          <aside className="lg:col-span-3 xl:col-span-2 flex lg:flex-col overflow-x-auto lg:overflow-visible gap-1 pb-2 lg:pb-0">
            {sidebarItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 text-xs font-medium whitespace-nowrap text-start transition-colors cursor-pointer shrink-0 ${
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

          <div className="lg:col-span-9 xl:col-span-10 min-w-0">
            {tab === 'overview' && (
              <div className="space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { label: 'Projects', val: projects.length },
                    { label: 'Services', val: services.length },
                    { label: 'Tournaments', val: tournaments.length },
                    { label: 'Registrations', val: registrations.length },
                    { label: 'News Posts', val: news.length },
                    { label: 'Contact Messages', val: messages.length },
                    { label: 'Support Tickets', val: tickets.length },
                    { label: 'Accounts', val: users.length },
                  ].map((stat) => (
                    <div key={stat.label} className="bg-[#111114] border border-white/10 p-5">
                      <p className="text-xs text-[#A1A1AA]">{stat.label}</p>
                      <p className="mt-1.5 text-2xl font-bold text-white tabular-nums">{stat.val}</p>
                    </div>
                  ))}
                </div>

                <div className="bg-[#111114] border border-white/10 p-6">
                  <h2 className="text-base font-semibold text-white mb-4">Integration Readiness</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    {[
                      { name: 'Firebase Auth & Firestore', ready: Boolean(configStatus?.firestoreDatabase) },
                      { name: 'Gmail OAuth Proxy', ready: Boolean(gmailToken) },
                      { name: `Server-Side AI (${configStatus?.geminiModel || 'gemini-helium'})`, ready: Boolean(configStatus?.geminiAI) },
                      { name: 'Resend Transactional Email', ready: Boolean(configStatus?.resendEmail) },
                      { name: 'Cloudflare D1 Package Included', ready: true },
                    ].map((row) => (
                      <div key={row.name} className="flex items-center justify-between border border-white/10 bg-[#050505] px-4 py-2.5">
                        <span className="text-[#A1A1AA]">{row.name}</span>
                        <span className={`text-xs font-medium ${row.ready ? 'text-emerald-400' : 'text-[#A1A1AA]'}`}>
                          {row.ready ? 'Configured' : 'Awaiting credentials'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'gmail' && (
              <div className="space-y-6">
                <div className="bg-[#111114] border border-white/10 p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-semibold text-white">Gmail Inbox</h2>
                      <p className="text-xs text-[#A1A1AA]">
                        Live messages fetched with your session permission via Google OAuth Bearer token.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!gmailToken ? (
                        <button
                          type="button"
                          onClick={() => void handleConnectGmail()}
                          disabled={gmailLoading}
                          className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer disabled:opacity-60"
                        >
                          {gmailLoading ? 'Connecting...' : 'Connect Gmail'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => void fetchGmail()}
                            disabled={gmailLoading}
                            className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer disabled:opacity-60"
                          >
                            {gmailLoading ? 'Loading...' : 'Load Inbox'}
                          </button>
                          <button
                            type="button"
                            onClick={disconnectGmail}
                            className="px-3 py-2 border border-white/20 hover:border-white text-white text-xs font-medium cursor-pointer"
                          >
                            Disconnect
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  {gmailMessages.length === 0 ? (
                    <p className="text-sm text-[#A1A1AA]">
                      {gmailToken
                        ? 'Click "Load Inbox" to fetch your latest messages.'
                        : 'Gmail access is separated from public Google Sign-In. Click "Connect Gmail" to authorize Gmail scopes only for this admin session.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {gmailMessages.map((m) => (
                        <div key={m.id} className="py-3">
                          <div className="flex items-center justify-between gap-3">
                            <p className={`text-sm ${m.unread ? 'font-semibold text-white' : 'text-[#A1A1AA]'}`}>
                              {m.subject}
                            </p>
                            <span className="text-xs text-[#A1A1AA] shrink-0">{m.date}</span>
                          </div>
                          <p className="text-xs text-[#A1A1AA] mt-0.5">{m.from}</p>
                          <p className="text-xs text-white/70 mt-1 line-clamp-2">{m.snippet}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#111114] border border-white/10 p-6 space-y-4">
                  <h2 className="text-lg font-semibold text-white">Compose &amp; Send Email</h2>
                  <input
                    type="email"
                    placeholder="Recipient email"
                    value={mailTo}
                    onChange={(e) => setMailTo(e.target.value)}
                    className={inputCls}
                  />
                  <input
                    placeholder="Subject"
                    value={mailSubject}
                    onChange={(e) => setMailSubject(e.target.value)}
                    className={inputCls}
                  />
                  <textarea
                    rows={4}
                    placeholder="Email body"
                    value={mailBody}
                    onChange={(e) => setMailBody(e.target.value)}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    disabled={!mailTo || !mailSubject || !mailBody}
                    onClick={() => setConfirmSendEmail(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" /> Send via Gmail
                  </button>
                </div>
              </div>
            )}

            {tab === 'projects' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem(
                      'projects',
                      { ...projForm, slug: slugify(projForm.title), authorId: user.uid, featured: false },
                      projForm.title
                    );
                    setProjForm({ title: '', category: 'Software', summary: '', description: '', imageUrl: '', externalUrl: '', status: 'draft' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white flex items-center gap-2">
                    <Plus className="w-4 h-4 text-[#FF1E32]" /> Add Project
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Title" value={projForm.title} onChange={(e) => setProjForm({ ...projForm, title: e.target.value })} className={inputCls} />
                    <input required placeholder="Category" value={projForm.category} onChange={(e) => setProjForm({ ...projForm, category: e.target.value })} className={inputCls} />
                    <select value={projForm.status} onChange={(e) => setProjForm({ ...projForm, status: e.target.value as ContentStatus })} className={inputCls}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <input required placeholder="Short summary" value={projForm.summary} onChange={(e) => setProjForm({ ...projForm, summary: e.target.value })} className={inputCls} />
                  <textarea required rows={3} placeholder="Full description" value={projForm.description} onChange={(e) => setProjForm({ ...projForm, description: e.target.value })} className={inputCls} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input placeholder="Image URL (optional)" value={projForm.imageUrl} onChange={(e) => setProjForm({ ...projForm, imageUrl: e.target.value })} className={inputCls} />
                    <input placeholder="External URL (optional)" value={projForm.externalUrl} onChange={(e) => setProjForm({ ...projForm, externalUrl: e.target.value })} className={inputCls} />
                  </div>
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Project</button>
                </form>

                <div className="bg-[#111114] border border-white/10 p-6 divide-y divide-white/10">
                  {projects.length === 0 ? <p className="text-sm text-[#A1A1AA]">No projects yet.</p> : projects.map((p) => (
                    <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">{p.title}</p>
                        <p className="text-xs text-[#A1A1AA]">{p.category} · {p.status}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => void updateItemStatus('projects', p.id, p.status === 'published' ? 'draft' : 'published', p.title)} className="text-xs text-[#A1A1AA] hover:text-white border border-white/15 px-2.5 py-1 cursor-pointer">
                          {p.status === 'published' ? 'Unpublish' : 'Publish'}
                        </button>
                        {isAdmin && (
                          <button type="button" onClick={() => setDeleteConfirm({ col: 'projects', id: p.id, label: p.title })} className="text-[#FF1E32] p-1 cursor-pointer" aria-label="Delete project">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'services' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem('services', { ...svcForm, slug: slugify(svcForm.title) }, svcForm.title);
                    setSvcForm({ title: '', category: 'Development', summary: '', description: '', order: 1, status: 'draft' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white">Add Service</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Title" value={svcForm.title} onChange={(e) => setSvcForm({ ...svcForm, title: e.target.value })} className={inputCls} />
                    <input required placeholder="Category" value={svcForm.category} onChange={(e) => setSvcForm({ ...svcForm, category: e.target.value })} className={inputCls} />
                    <select value={svcForm.status} onChange={(e) => setSvcForm({ ...svcForm, status: e.target.value as ContentStatus })} className={inputCls}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <input required placeholder="Summary" value={svcForm.summary} onChange={(e) => setSvcForm({ ...svcForm, summary: e.target.value })} className={inputCls} />
                  <textarea required rows={3} placeholder="Description" value={svcForm.description} onChange={(e) => setSvcForm({ ...svcForm, description: e.target.value })} className={inputCls} />
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Service</button>
                </form>

                <div className="bg-[#111114] border border-white/10 p-6 divide-y divide-white/10">
                  {services.length === 0 ? <p className="text-sm text-[#A1A1AA]">No services yet.</p> : services.map((s) => (
                    <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">{s.title}</p>
                        <p className="text-xs text-[#A1A1AA]">{s.category} · {s.status}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => void updateItemStatus('services', s.id, s.status === 'published' ? 'draft' : 'published', s.title)} className="text-xs border border-white/15 px-2.5 py-1 text-[#A1A1AA] hover:text-white cursor-pointer">
                          {s.status === 'published' ? 'Unpublish' : 'Publish'}
                        </button>
                        {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'services', id: s.id, label: s.title })} className="text-[#FF1E32] p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'technology' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem('technologyItems', techForm, techForm.title);
                    setTechForm({ title: '', area: 'Engineering', summary: '', description: '', order: 1, status: 'draft' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white">Add Technology Content</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Title" value={techForm.title} onChange={(e) => setTechForm({ ...techForm, title: e.target.value })} className={inputCls} />
                    <input required placeholder="Area" value={techForm.area} onChange={(e) => setTechForm({ ...techForm, area: e.target.value })} className={inputCls} />
                    <select value={techForm.status} onChange={(e) => setTechForm({ ...techForm, status: e.target.value as ContentStatus })} className={inputCls}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <input required placeholder="Summary" value={techForm.summary} onChange={(e) => setTechForm({ ...techForm, summary: e.target.value })} className={inputCls} />
                  <textarea required rows={3} placeholder="Description" value={techForm.description} onChange={(e) => setTechForm({ ...techForm, description: e.target.value })} className={inputCls} />
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Entry</button>
                </form>

                <div className="bg-[#111114] border border-white/10 p-6 divide-y divide-white/10">
                  {techItems.length === 0 ? <p className="text-sm text-[#A1A1AA]">No custom technology items yet.</p> : techItems.map((it) => (
                    <div key={it.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">{it.title}</p>
                        <p className="text-xs text-[#A1A1AA]">{it.area} · {it.status}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => void updateItemStatus('technologyItems', it.id, it.status === 'published' ? 'draft' : 'published', it.title)} className="text-xs border border-white/15 px-2.5 py-1 text-[#A1A1AA] hover:text-white cursor-pointer">
                          {it.status === 'published' ? 'Unpublish' : 'Publish'}
                        </button>
                        {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'technologyItems', id: it.id, label: it.title })} className="text-[#FF1E32] p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'esports' && (
              <div className="space-y-8">
                {/* Tournaments */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem('tournaments', {
                      title: tournForm.title,
                      gameTitle: tournForm.gameTitle,
                      description: tournForm.description,
                      rules: tournForm.rules,
                      eligibility: tournForm.eligibility,
                      registrationOpenDate: tournForm.openDate,
                      registrationCloseDate: tournForm.closeDate,
                      status: tournForm.status,
                    }, tournForm.title);
                    setTournForm({ title: '', gameTitle: '', description: '', rules: '', eligibility: '', openDate: '', closeDate: '', status: 'draft' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white">Create Gaming Tournament</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Tournament Name" value={tournForm.title} onChange={(e) => setTournForm({ ...tournForm, title: e.target.value })} className={inputCls} />
                    <input required placeholder="Game Title" value={tournForm.gameTitle} onChange={(e) => setTournForm({ ...tournForm, gameTitle: e.target.value })} className={inputCls} />
                    <select value={tournForm.status} onChange={(e) => setTournForm({ ...tournForm, status: e.target.value as EventStatus })} className={inputCls}>
                      <option value="draft">Draft</option>
                      <option value="open">Open for Registration</option>
                      <option value="ongoing">Ongoing</option>
                      <option value="completed">Completed</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <textarea required rows={2} placeholder="Description" value={tournForm.description} onChange={(e) => setTournForm({ ...tournForm, description: e.target.value })} className={inputCls} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input placeholder="Open Date (e.g. 2027-01-10)" value={tournForm.openDate} onChange={(e) => setTournForm({ ...tournForm, openDate: e.target.value })} className={inputCls} />
                    <input placeholder="Close Date (e.g. 2027-01-25)" value={tournForm.closeDate} onChange={(e) => setTournForm({ ...tournForm, closeDate: e.target.value })} className={inputCls} />
                  </div>
                  <textarea rows={2} placeholder="Rules & eligibility" value={tournForm.rules} onChange={(e) => setTournForm({ ...tournForm, rules: e.target.value })} className={inputCls} />
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Tournament</button>
                  <div className="pt-4 divide-y divide-white/10">
                    {tournaments.map((tItem) => (
                      <div key={tItem.id} className="py-2.5 flex items-center justify-between text-sm">
                        <span>{tItem.title} <span className="text-xs text-[#A1A1AA]">· {tItem.gameTitle} · {tItem.status}</span></span>
                        {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'tournaments', id: tItem.id, label: tItem.title })} className="text-[#FF1E32] p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                      </div>
                    ))}
                  </div>
                </form>

                {/* Teams */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem('esportsTeams', teamForm, teamForm.name);
                    setTeamForm({ name: '', gameCategory: '', description: '', managerName: '', status: 'active' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white">Create Gaming Team</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Team Name" value={teamForm.name} onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })} className={inputCls} />
                    <input required placeholder="Game Category" value={teamForm.gameCategory} onChange={(e) => setTeamForm({ ...teamForm, gameCategory: e.target.value })} className={inputCls} />
                    <input placeholder="Manager Name" value={teamForm.managerName} onChange={(e) => setTeamForm({ ...teamForm, managerName: e.target.value })} className={inputCls} />
                  </div>
                  <textarea rows={2} placeholder="Team description" value={teamForm.description} onChange={(e) => setTeamForm({ ...teamForm, description: e.target.value })} className={inputCls} />
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Team</button>
                  <div className="pt-4 divide-y divide-white/10">
                    {esportsTeams.map((tm) => (
                      <div key={tm.id} className="py-2.5 flex items-center justify-between text-sm">
                        <span>{tm.name} <span className="text-xs text-[#A1A1AA]">· {tm.gameCategory} · {tm.status}</span></span>
                        {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'esportsTeams', id: tm.id, label: tm.name })} className="text-[#FF1E32] p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                      </div>
                    ))}
                  </div>
                </form>

                {/* Competitions */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem('competitions', compForm, compForm.title);
                    setCompForm({ title: '', gameTitle: '', description: '', format: '', standingsNote: '', status: 'draft' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white">Create Esports Competition</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Competition Title" value={compForm.title} onChange={(e) => setCompForm({ ...compForm, title: e.target.value })} className={inputCls} />
                    <input required placeholder="Game Title" value={compForm.gameTitle} onChange={(e) => setCompForm({ ...compForm, gameTitle: e.target.value })} className={inputCls} />
                    <select value={compForm.status} onChange={(e) => setCompForm({ ...compForm, status: e.target.value as EventStatus })} className={inputCls}>
                      <option value="draft">Draft</option>
                      <option value="open">Open</option>
                      <option value="ongoing">Ongoing</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>
                  <textarea required rows={2} placeholder="Description" value={compForm.description} onChange={(e) => setCompForm({ ...compForm, description: e.target.value })} className={inputCls} />
                  <textarea rows={2} placeholder="Verified standings note (publish only when confirmed)" value={compForm.standingsNote} onChange={(e) => setCompForm({ ...compForm, standingsNote: e.target.value })} className={inputCls} />
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Competition</button>
                  <div className="pt-4 divide-y divide-white/10">
                    {competitions.map((cp) => (
                      <div key={cp.id} className="py-2.5 flex items-center justify-between text-sm">
                        <span>{cp.title} <span className="text-xs text-[#A1A1AA]">· {cp.gameTitle} · {cp.status}</span></span>
                        {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'competitions', id: cp.id, label: cp.title })} className="text-[#FF1E32] p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                      </div>
                    ))}
                  </div>
                </form>
              </div>
            )}

            {tab === 'registrations' && (
              <div className="bg-[#111114] border border-white/10 p-6">
                <h2 className="text-lg font-semibold text-white mb-4">Participant Registrations</h2>
                {registrations.length === 0 ? <p className="text-sm text-[#A1A1AA]">No participant registrations yet.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-[#A1A1AA] border-b border-white/10">
                        <tr>
                          <th className="py-2 text-start">Event</th>
                          <th className="py-2 text-start">Participant</th>
                          <th className="py-2 text-start">In-Game ID</th>
                          <th className="py-2 text-start">Status</th>
                          <th className="py-2 text-end">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {registrations.map((r) => (
                          <tr key={r.id}>
                            <td className="py-3 pe-4 text-white">{r.targetTitle}</td>
                            <td className="py-3 pe-4 text-[#A1A1AA]">{r.participantName}</td>
                            <td className="py-3 pe-4 font-mono text-xs text-[#A1A1AA]">{r.inGameId}</td>
                            <td className="py-3 pe-4 capitalize text-[#A1A1AA]">{r.status}</td>
                            <td className="py-3 text-end space-x-2 whitespace-nowrap">
                              <button type="button" onClick={() => void updateItemStatus('registrations', r.id, 'approved', r.participantName)} className="text-xs text-emerald-400 hover:underline cursor-pointer">Approve</button>
                              <button type="button" onClick={() => void updateItemStatus('registrations', r.id, 'rejected', r.participantName)} className="text-xs text-[#FF1E32] hover:underline cursor-pointer">Reject</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {tab === 'news' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem('newsPosts', { ...newsForm, slug: slugify(newsForm.title), authorId: user.uid, publishedAt: serverTimestamp() }, newsForm.title);
                    setNewsForm({ title: '', category: 'Announcement', summary: '', content: '', imageUrl: '', status: 'draft' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white">Create Announcement</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Headline" value={newsForm.title} onChange={(e) => setNewsForm({ ...newsForm, title: e.target.value })} className={inputCls} />
                    <input required placeholder="Category" value={newsForm.category} onChange={(e) => setNewsForm({ ...newsForm, category: e.target.value })} className={inputCls} />
                    <select value={newsForm.status} onChange={(e) => setNewsForm({ ...newsForm, status: e.target.value as ContentStatus })} className={inputCls}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <input required placeholder="Summary" value={newsForm.summary} onChange={(e) => setNewsForm({ ...newsForm, summary: e.target.value })} className={inputCls} />
                  <textarea required rows={4} placeholder="Full article content" value={newsForm.content} onChange={(e) => setNewsForm({ ...newsForm, content: e.target.value })} className={inputCls} />
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Post</button>
                </form>

                <div className="bg-[#111114] border border-white/10 p-6 divide-y divide-white/10">
                  {news.length === 0 ? <p className="text-sm text-[#A1A1AA]">No news posts yet.</p> : news.map((n) => (
                    <div key={n.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-white">{n.title}</p>
                        <p className="text-xs text-[#A1A1AA]">{n.category} · {n.status}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => void updateItemStatus('newsPosts', n.id, n.status === 'published' ? 'draft' : 'published', n.title)} className="text-xs border border-white/15 px-2.5 py-1 text-[#A1A1AA] hover:text-white cursor-pointer">
                          {n.status === 'published' ? 'Unpublish' : 'Publish'}
                        </button>
                        {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'newsPosts', id: n.id, label: n.title })} className="text-[#FF1E32] p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'partners' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem('partners', partnerForm, partnerForm.name);
                    setPartnerForm({ name: '', description: '', logoUrl: '', websiteUrl: '', verified: false, order: 1, status: 'draft' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white">Add Verified Partner</h2>
                  <p className="text-xs text-[#A1A1AA]">Only entries marked both Verified and Published appear on the public website.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input required placeholder="Partner Name" value={partnerForm.name} onChange={(e) => setPartnerForm({ ...partnerForm, name: e.target.value })} className={inputCls} />
                    <select value={partnerForm.status} onChange={(e) => setPartnerForm({ ...partnerForm, status: e.target.value as ContentStatus })} className={inputCls}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>
                  <input placeholder="Description" value={partnerForm.description} onChange={(e) => setPartnerForm({ ...partnerForm, description: e.target.value })} className={inputCls} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input placeholder="Logo URL" value={partnerForm.logoUrl} onChange={(e) => setPartnerForm({ ...partnerForm, logoUrl: e.target.value })} className={inputCls} />
                    <input placeholder="Website URL" value={partnerForm.websiteUrl} onChange={(e) => setPartnerForm({ ...partnerForm, websiteUrl: e.target.value })} className={inputCls} />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
                    <input type="checkbox" checked={partnerForm.verified} onChange={(e) => setPartnerForm({ ...partnerForm, verified: e.target.checked })} className="accent-[#FF1E32]" />
                    I confirm this partner relationship is genuine and approved for public display.
                  </label>
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Partner</button>
                </form>

                <div className="bg-[#111114] border border-white/10 p-6 divide-y divide-white/10">
                  {partners.length === 0 ? <p className="text-sm text-[#A1A1AA]">No partners configured.</p> : partners.map((p) => (
                    <div key={p.id} className="py-3 flex items-center justify-between">
                      <span>{p.name} <span className="text-xs text-[#A1A1AA]">· {p.verified ? 'Verified' : 'Unverified'} · {p.status}</span></span>
                      {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'partners', id: p.id, label: p.name })} className="text-[#FF1E32] p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'team' && (
              <div className="space-y-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void createItem('companyTeam', memberForm, memberForm.name);
                    setMemberForm({ name: '', role: '', bio: '', imageUrl: '', order: 1, status: 'draft' });
                  }}
                  className="bg-[#111114] border border-white/10 p-6 space-y-3"
                >
                  <h2 className="text-base font-semibold text-white">Add Company Team Member</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input required placeholder="Full Name" value={memberForm.name} onChange={(e) => setMemberForm({ ...memberForm, name: e.target.value })} className={inputCls} />
                    <input required placeholder="Role / Title" value={memberForm.role} onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })} className={inputCls} />
                    <select value={memberForm.status} onChange={(e) => setMemberForm({ ...memberForm, status: e.target.value as ContentStatus })} className={inputCls}>
                      <option value="draft">Draft</option>
                      <option value="published">Published</option>
                    </select>
                  </div>
                  <textarea rows={2} placeholder="Bio" value={memberForm.bio} onChange={(e) => setMemberForm({ ...memberForm, bio: e.target.value })} className={inputCls} />
                  <input placeholder="Profile Image URL (optional)" value={memberForm.imageUrl} onChange={(e) => setMemberForm({ ...memberForm, imageUrl: e.target.value })} className={inputCls} />
                  <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">Save Member</button>
                </form>

                <div className="bg-[#111114] border border-white/10 p-6 divide-y divide-white/10">
                  {companyTeam.length === 0 ? <p className="text-sm text-[#A1A1AA]">No company team profiles yet.</p> : companyTeam.map((m) => (
                    <div key={m.id} className="py-3 flex items-center justify-between">
                      <span>{m.name} <span className="text-xs text-[#A1A1AA]">· {m.role} · {m.status}</span></span>
                      {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'companyTeam', id: m.id, label: m.name })} className="text-[#FF1E32] p-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'messages' && (
              <div className="bg-[#111114] border border-white/10 p-6">
                <h2 className="text-lg font-semibold text-white mb-4">Contact Messages</h2>
                {messages.length === 0 ? <p className="text-sm text-[#A1A1AA]">No contact messages received yet.</p> : (
                  <div className="divide-y divide-white/10">
                    {messages.map((m) => (
                      <div key={m.id} className="py-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-white">{m.subject}</p>
                          <span className="text-xs text-[#A1A1AA] capitalize">{m.status} · {formatTimestamp(m.createdAt)}</span>
                        </div>
                        <p className="text-xs text-[#FF1E32]">{m.name} &lt;{m.email}&gt; · {m.category}</p>
                        <p className="text-sm text-[#A1A1AA] whitespace-pre-line">{m.message}</p>
                        <div className="flex items-center gap-3 pt-1">
                          <button type="button" onClick={() => void updateItemStatus('contactMessages', m.id, 'reviewed', m.subject)} className="text-xs text-[#A1A1AA] hover:text-white cursor-pointer">Mark Reviewed</button>
                          <button type="button" onClick={() => void updateItemStatus('contactMessages', m.id, 'replied', m.subject)} className="text-xs text-emerald-400 hover:underline cursor-pointer">Mark Replied</button>
                          {isAdmin && <button type="button" onClick={() => setDeleteConfirm({ col: 'contactMessages', id: m.id, label: m.subject })} className="text-xs text-[#FF1E32] hover:underline cursor-pointer">Delete</button>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'tickets' && (
              <div className="bg-[#111114] border border-white/10 p-6">
                <h2 className="text-lg font-semibold text-white mb-4">Support Tickets Desk</h2>
                {tickets.length === 0 ? <p className="text-sm text-[#A1A1AA]">No support tickets yet.</p> : (
                  <div className="divide-y divide-white/10">
                    {tickets.map((tk) => (
                      <div key={tk.id} className="py-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-white">
                            <span className="font-mono text-xs text-[#FF1E32] me-2">{tk.ticketNumber}</span>
                            {tk.subject}
                          </p>
                          <select
                            value={tk.status}
                            onChange={(e) => void updateItemStatus('supportTickets', tk.id, e.target.value, tk.ticketNumber)}
                            className="bg-[#050505] border border-white/15 px-2.5 py-1 text-xs text-white"
                          >
                            <option value="open">Open</option>
                            <option value="in_progress">In Progress</option>
                            <option value="waiting_user">Waiting for User</option>
                            <option value="resolved">Resolved</option>
                            <option value="closed">Closed</option>
                          </select>
                        </div>
                        <p className="text-xs text-[#A1A1AA]">{tk.userEmail} · {tk.category} · Priority: {tk.priority}</p>
                        <p className="text-sm text-[#A1A1AA]">{tk.description}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'users' && (
              <div className="bg-[#111114] border border-white/10 p-6">
                <h2 className="text-lg font-semibold text-white mb-4">Users &amp; Role Management</h2>
                {users.length === 0 ? <p className="text-sm text-[#A1A1AA]">No user records loaded.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-[#A1A1AA] border-b border-white/10">
                        <tr>
                          <th className="py-2 text-start">Name</th>
                          <th className="py-2 text-start">Email</th>
                          <th className="py-2 text-start">Role</th>
                          <th className="py-2 text-end">Assign</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {users.map((u) => (
                          <tr key={u.uid}>
                            <td className="py-3 pe-4 text-white">{u.displayName}</td>
                            <td className="py-3 pe-4 text-[#A1A1AA]">{u.email}</td>
                            <td className="py-3 pe-4 capitalize text-white">{u.role}</td>
                            <td className="py-3 text-end">
                              {isOwner && u.role !== 'owner' ? (
                                <select
                                  value={u.role}
                                  onChange={(e) => void handleAssignRole(u, e.target.value as StaffRole | 'user')}
                                  className="bg-[#050505] border border-white/15 px-2.5 py-1 text-xs text-white"
                                >
                                  <option value="user">Registered User</option>
                                  <option value="team_manager">Team Manager</option>
                                  <option value="moderator">Moderator</option>
                                  <option value="editor">Editor</option>
                                  <option value="admin">Admin</option>
                                </select>
                              ) : (
                                <span className="text-xs text-[#A1A1AA]">Owner only</span>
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

            {tab === 'community' && <CommunityAdminPanel />}

            {tab === 'translations' && (
              <form onSubmit={handleSaveTranslation} className="bg-[#111114] border border-white/10 p-6 space-y-4 max-w-2xl">
                <h2 className="text-lg font-semibold text-white">Translation Override Manager</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select value={transLang} onChange={(e) => setTransLang(e.target.value)} className={inputCls}>
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>{l.label} ({l.nativeLabel})</option>
                    ))}
                  </select>
                  <select value={transKey} onChange={(e) => setTransKey(e.target.value)} className={inputCls}>
                    {Object.keys(BASE_EN).map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                </div>
                <p className="text-xs text-[#A1A1AA]">Default English: &ldquo;{BASE_EN[transKey]}&rdquo;</p>
                <input required placeholder="Custom translated text" value={transValue} onChange={(e) => setTransValue(e.target.value)} className={inputCls} />
                <button type="submit" className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer">
                  Save Override
                </button>
              </form>
            )}

            {tab === 'settings' && (
              <form onSubmit={handleSaveSettings} className="bg-[#111114] border border-white/10 p-6 space-y-4">
                <h2 className="text-lg font-semibold text-white">Website Content, Socials &amp; Policy Drafts</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input placeholder="Hero Heading" value={settingsForm.heroHeading} onChange={(e) => setSettingsForm({ ...settingsForm, heroHeading: e.target.value })} className={inputCls} />
                  <input placeholder="Official Contact Email" value={settingsForm.contactEmail} onChange={(e) => setSettingsForm({ ...settingsForm, contactEmail: e.target.value })} className={inputCls} />
                </div>
                <input placeholder="Hero Subtitle" value={settingsForm.heroSubtitle} onChange={(e) => setSettingsForm({ ...settingsForm, heroSubtitle: e.target.value })} className={inputCls} />
                <textarea rows={3} placeholder="About Introduction" value={settingsForm.aboutIntro} onChange={(e) => setSettingsForm({ ...settingsForm, aboutIntro: e.target.value })} className={inputCls} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <textarea rows={2} placeholder="Mission" value={settingsForm.aboutMission} onChange={(e) => setSettingsForm({ ...settingsForm, aboutMission: e.target.value })} className={inputCls} />
                  <textarea rows={2} placeholder="Vision" value={settingsForm.aboutVision} onChange={(e) => setSettingsForm({ ...settingsForm, aboutVision: e.target.value })} className={inputCls} />
                </div>
                <textarea rows={3} placeholder="Company History" value={settingsForm.aboutHistory} onChange={(e) => setSettingsForm({ ...settingsForm, aboutHistory: e.target.value })} className={inputCls} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input placeholder="Discord URL" value={settingsForm.discordUrl} onChange={(e) => setSettingsForm({ ...settingsForm, discordUrl: e.target.value })} className={inputCls} />
                  <input placeholder="YouTube URL" value={settingsForm.socialYoutube} onChange={(e) => setSettingsForm({ ...settingsForm, socialYoutube: e.target.value })} className={inputCls} />
                  <input placeholder="X / Twitter URL" value={settingsForm.socialX} onChange={(e) => setSettingsForm({ ...settingsForm, socialX: e.target.value })} className={inputCls} />
                  <input placeholder="Instagram URL" value={settingsForm.socialInstagram} onChange={(e) => setSettingsForm({ ...settingsForm, socialInstagram: e.target.value })} className={inputCls} />
                  <input placeholder="GitHub URL" value={settingsForm.socialGithub} onChange={(e) => setSettingsForm({ ...settingsForm, socialGithub: e.target.value })} className={inputCls} />
                </div>
                <textarea rows={4} placeholder="Privacy Policy Draft" value={settingsForm.privacyPolicyDraft} onChange={(e) => setSettingsForm({ ...settingsForm, privacyPolicyDraft: e.target.value })} className={inputCls} />
                <textarea rows={4} placeholder="Terms of Service Draft" value={settingsForm.termsDraft} onChange={(e) => setSettingsForm({ ...settingsForm, termsDraft: e.target.value })} className={inputCls} />
                <textarea rows={3} placeholder="Cookie Policy Draft" value={settingsForm.cookiePolicyDraft} onChange={(e) => setSettingsForm({ ...settingsForm, cookiePolicyDraft: e.target.value })} className={inputCls} />
                <textarea rows={3} placeholder="Esports Rules Draft" value={settingsForm.esportsRulesDraft} onChange={(e) => setSettingsForm({ ...settingsForm, esportsRulesDraft: e.target.value })} className={inputCls} />
                <button type="submit" className="px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer">
                  Save Website Settings
                </button>
              </form>
            )}

            {tab === 'audit' && (
              <div className="bg-[#111114] border border-white/10 p-6">
                <h2 className="text-lg font-semibold text-white mb-4">Audit Logs (Immutable)</h2>
                {auditLogs.length === 0 ? <p className="text-sm text-[#A1A1AA]">No audit entries recorded yet.</p> : (
                  <div className="divide-y divide-white/10">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="py-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-white">{log.action} · {log.resourceType}</span>
                          <span className="text-xs text-[#A1A1AA] tabular-nums">{formatTimestamp(log.createdAt)}</span>
                        </div>
                        <p className="text-xs text-[#A1A1AA] mt-0.5">{log.actorEmail} — {log.summary}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteConfirm)}
        title="Confirm Permanent Deletion"
        description={`Are you sure you want to permanently delete "${deleteConfirm?.label || ''}"? This action cannot be undone.`}
        confirmLabel="Delete Permanently"
        destructive
        onConfirm={() => void handleDeleteConfirmed()}
        onCancel={() => setDeleteConfirm(null)}
      />

      <ConfirmModal
        open={confirmSendEmail}
        title="Confirm Outgoing Email"
        description={`Send an email via Gmail to "${mailTo}" with subject "${mailSubject}"?`}
        confirmLabel="Send Email"
        onConfirm={() => void executeSendEmail()}
        onCancel={() => setConfirmSendEmail(false)}
      />
    </div>
  );
}
