import { useEffect, useState, useCallback, FormEvent, ChangeEvent } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Trophy,
  Plus,
  Search,
  Users,
  Calendar,
  Flag,
  ArrowLeft,
  Star,
  Shield,
  Swords,
  CheckCircle2,
  AlertTriangle,
  Megaphone,
  Trash2,
  Upload,
  X,
  User as UserIcon,
} from 'lucide-react';
import { db, formatTimestamp } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import {
  UserTournament,
  UserTournamentFormat,
  TournamentParticipant,
  TournamentTeamRecord,
  TournamentMatchRecord,
  TournamentUpdatePost,
  TournamentReportRecord,
  TournamentPlatformSettings,
} from '../lib/types';
import {
  TOURNAMENT_FORMAT_LABELS,
  generateBracket,
  computeStandings,
  BracketSeed,
} from '../lib/brackets';
import { isSafeAvatarUrl } from '../lib/avatars';
import { ConfirmModal } from '../components/ConfirmModal';

interface TournamentsPageProps {
  tournamentId?: string;
}

type DetailTab = 'overview' | 'participants' | 'teams' | 'brackets' | 'standings' | 'updates' | 'manage';
type ListView = 'browse' | 'oversight';

const FORMAT_OPTIONS: UserTournamentFormat[] = [
  'single_elimination',
  'double_elimination',
  'round_robin',
  'group_stage',
  'group_knockout',
  'custom',
];

function safeStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case 'open':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    case 'ongoing':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'pending_approval':
      return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40';
    case 'completed':
      return 'bg-white/10 text-white border-white/20';
    case 'cancelled':
    case 'rejected':
      return 'bg-[#FF1E32]/15 text-[#FF1E32] border-[#FF1E32]/40';
    default:
      return 'bg-white/5 text-[#A1A1AA] border-white/15';
  }
}

export function TournamentsPage({ tournamentId }: TournamentsPageProps) {
  const { user, profile, authReady, isTournamentManager, isAdmin, navigate } = useApp();

  const [listView, setListView] = useState<ListView>('browse');
  const [tournaments, setTournaments] = useState<UserTournament[]>([]);
  const [reports, setReports] = useState<TournamentReportRecord[]>([]);
  const [platformSettings, setPlatformSettings] = useState<TournamentPlatformSettings>({
    requireApproval: false,
  });
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [formatFilter, setFormatFilter] = useState('all');

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formGame, setFormGame] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formBanner, setFormBanner] = useState('');
  const [formFormat, setFormFormat] = useState<UserTournamentFormat>('single_elimination');
  const [formParticipation, setFormParticipation] = useState<'solo' | 'team'>('solo');
  const [formMinP, setFormMinP] = useState(2);
  const [formMaxP, setFormMaxP] = useState(16);
  const [formRegOpen, setFormRegOpen] = useState('');
  const [formRegClose, setFormRegClose] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formTimezone, setFormTimezone] = useState('UTC');
  const [formRules, setFormRules] = useState('');
  const [formScheduleNotes, setFormScheduleNotes] = useState('');
  const [formVisibility, setFormVisibility] = useState<'public' | 'private'>('public');
  const [bannerUploading, setBannerUploading] = useState(false);

  // Detail state
  const [detail, setDetail] = useState<UserTournament | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('overview');
  const [participants, setParticipants] = useState<TournamentParticipant[]>([]);
  const [teams, setTeams] = useState<TournamentTeamRecord[]>([]);
  const [matches, setMatches] = useState<TournamentMatchRecord[]>([]);
  const [updates, setUpdates] = useState<TournamentUpdatePost[]>([]);

  // Registration modal
  const [regOpen, setRegOpen] = useState(false);
  const [regInGameId, setRegInGameId] = useState('');
  const [regTeamName, setRegTeamName] = useState('');
  const [regConsent, setRegConsent] = useState(false);

  // Team creation
  const [newTeamName, setNewTeamName] = useState('');

  // Update announcement
  const [updTitle, setUpdTitle] = useState('');
  const [updBody, setUpdBody] = useState('');

  // Match score editing
  const [editingMatch, setEditingMatch] = useState<TournamentMatchRecord | null>(null);
  const [editScoreA, setEditScoreA] = useState('');
  const [editScoreB, setEditScoreB] = useState('');
  const [editWinnerId, setEditWinnerId] = useState('');
  const [editScheduledAt, setEditScheduledAt] = useState('');
  const [editNotes, setEditNotes] = useState('');

  // Report modal
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Misleading information or scam risk');
  const [reportDetails, setReportDetails] = useState('');

  // Cancel modal
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Confirm dialogs
  const [deleteTarget, setDeleteTarget] = useState<UserTournament | null>(null);
  const [withdrawConfirm, setWithdrawConfirm] = useState(false);
  const [bracketConfirm, setBracketConfirm] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadSettingsAndList = useCallback(async () => {
    setLoading(true);
    try {
      const settingsSnap = await getDoc(doc(db, 'platformSettings', 'tournaments')).catch(() => null);
      if (settingsSnap && settingsSnap.exists()) {
        setPlatformSettings(settingsSnap.data() as TournamentPlatformSettings);
      }

      const listMap = new Map<string, UserTournament>();
      if (isTournamentManager) {
        const allSnap = await getDocs(query(collection(db, 'userTournaments'), limit(100)));
        allSnap.docs.forEach((d) =>
          listMap.set(d.id, { id: d.id, ...(d.data() as Omit<UserTournament, 'id'>) })
        );
      } else {
        const pubSnap = await getDocs(
          query(collection(db, 'userTournaments'), where('visibility', '==', 'public'), limit(100))
        ).catch(() => null);
        if (pubSnap) {
          pubSnap.docs.forEach((d) =>
            listMap.set(d.id, { id: d.id, ...(d.data() as Omit<UserTournament, 'id'>) })
          );
        }
        if (user) {
          const ownSnap = await getDocs(
            query(collection(db, 'userTournaments'), where('organizerUid', '==', user.uid), limit(50))
          ).catch(() => null);
          if (ownSnap) {
            ownSnap.docs.forEach((d) =>
              listMap.set(d.id, { id: d.id, ...(d.data() as Omit<UserTournament, 'id'>) })
            );
          }
        }
      }

      const list = Array.from(listMap.values());
      list.sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
      setTournaments(list);

      if (isTournamentManager) {
        const repSnap = await getDocs(query(collection(db, 'tournamentReports'), limit(100))).catch(() => null);
        if (repSnap) {
          setReports(
            repSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TournamentReportRecord, 'id'>) }))
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [isTournamentManager, user]);

  const loadDetail = useCallback(async (tid: string) => {
    setLoading(true);
    setError(null);
    try {
      const snap = await getDoc(doc(db, 'userTournaments', tid));
      if (!snap.exists()) {
        setDetail(null);
        setLoading(false);
        return;
      }
      setDetail({ id: snap.id, ...(snap.data() as Omit<UserTournament, 'id'>) });

      const [pSnap, tSnap, mSnap, uSnap] = await Promise.allSettled([
        getDocs(query(collection(db, 'userTournaments', tid, 'participants'), limit(256))),
        getDocs(query(collection(db, 'userTournaments', tid, 'teams'), limit(100))),
        getDocs(query(collection(db, 'userTournaments', tid, 'matches'), limit(300))),
        getDocs(query(collection(db, 'userTournaments', tid, 'updates'), limit(50))),
      ]);

      if (pSnap.status === 'fulfilled') {
        setParticipants(
          pSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TournamentParticipant, 'id'>) }))
        );
      }
      if (tSnap.status === 'fulfilled') {
        setTeams(
          tSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TournamentTeamRecord, 'id'>) }))
        );
      }
      if (mSnap.status === 'fulfilled') {
        const loaded = mSnap.value.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TournamentMatchRecord, 'id'>),
        }));
        loaded.sort((a, b) => a.stage.localeCompare(b.stage) || a.round - b.round || a.position - b.position);
        setMatches(loaded);
      }
      if (uSnap.status === 'fulfilled') {
        setUpdates(
          uSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TournamentUpdatePost, 'id'>) }))
        );
      }
    } catch {
      setError('Unable to load tournament details. You may need to sign in to view private tournaments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (tournamentId) {
      void loadDetail(tournamentId);
    } else {
      setDetail(null);
      void loadSettingsAndList();
    }
  }, [authReady, tournamentId, loadDetail, loadSettingsAndList]);

  const handleBannerUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setError('Banner must be PNG, JPEG, WebP, or GIF.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Banner image must be under 4 MB.');
      return;
    }
    setBannerUploading(true);
    setError(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(file);
      });
      const token = await user.getIdToken();
      const res = await fetch('/api/community/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ filename: file.name, dataBase64 }),
      });
      const payload = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !payload.url) throw new Error(payload.error || 'Banner upload failed.');
      setFormBanner(payload.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload banner.');
    } finally {
      setBannerUploading(false);
    }
  };

  const handleCreateTournament = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/auth');
      return;
    }
    if (profile?.suspended) {
      setError('Suspended accounts cannot create tournaments.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const initialStatus = platformSettings.requireApproval && !isTournamentManager ? 'pending_approval' : 'open';
      const ref = await addDoc(collection(db, 'userTournaments'), {
        name: formName.trim().slice(0, 140),
        gameName: formGame.trim().slice(0, 80),
        description: formDesc.trim().slice(0, 3000),
        bannerUrl: formBanner.trim().slice(0, 500),
        format: formFormat,
        participationType: formParticipation,
        minParticipants: Math.max(2, Number(formMinP) || 2),
        maxParticipants: Math.min(256, Math.max(Number(formMinP) || 2, Number(formMaxP) || 16)),
        registrationOpenAt: formRegOpen,
        registrationCloseAt: formRegClose,
        tournamentDate: formDate || new Date().toISOString().slice(0, 10),
        timezone: formTimezone || 'UTC',
        rules: formRules.trim().slice(0, 4000),
        scheduleNotes: formScheduleNotes.trim().slice(0, 1500),
        visibility: formVisibility,
        status: initialStatus,
        featured: false,
        organizerUid: user.uid,
        organizerName: (profile?.displayName || user.displayName || 'Organizer').slice(0, 80),
        organizerAvatar: isSafeAvatarUrl(profile?.photoURL || user.photoURL || '')
          ? (profile?.photoURL || user.photoURL || '')
          : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCreateOpen(false);
      setFormName('');
      setFormGame('');
      setFormDesc('');
      setFormBanner('');
      setFormRules('');
      setFormScheduleNotes('');
      setNotice(
        initialStatus === 'pending_approval'
          ? 'Tournament created and submitted for Tournament Manager approval.'
          : 'Tournament published and open for registration!'
      );
      navigate(`/tournaments/${ref.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create tournament. Check your fields and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterParticipant = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !detail) return;
    if (!regConsent) {
      setError('Please accept the tournament rules and privacy terms.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const av = profile?.photoURL || user.photoURL || '';
      await setDoc(doc(db, 'userTournaments', detail.id, 'participants', user.uid), {
        tournamentId: detail.id,
        userId: user.uid,
        displayName: (profile?.displayName || user.displayName || 'Player').slice(0, 80),
        avatarUrl: isSafeAvatarUrl(av) ? av : '',
        inGameId: regInGameId.trim().slice(0, 80),
        teamName: regTeamName.trim().slice(0, 80),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRegOpen(false);
      setNotice('Registered! Your entry is awaiting organizer approval.');
      await loadDetail(detail.id);
    } catch {
      setError('Unable to complete registration.');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async () => {
    if (!user || !detail) return;
    setWithdrawConfirm(false);
    setBusy(true);
    try {
      await updateDoc(doc(db, 'userTournaments', detail.id, 'participants', user.uid), {
        status: 'withdrawn',
        updatedAt: serverTimestamp(),
      });
      setNotice('Registration withdrawn.');
      await loadDetail(detail.id);
    } catch {
      setError('Unable to withdraw registration.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !detail || newTeamName.trim().length < 2) return;
    setBusy(true);
    try {
      await addDoc(collection(db, 'userTournaments', detail.id, 'teams'), {
        tournamentId: detail.id,
        name: newTeamName.trim().slice(0, 80),
        captainUid: user.uid,
        captainName: (profile?.displayName || user.displayName || 'Captain').slice(0, 80),
        memberNames: [profile?.displayName || user.displayName || 'Captain'],
        createdAt: serverTimestamp(),
      });
      setNewTeamName('');
      setNotice('Team created.');
      await loadDetail(detail.id);
    } catch {
      setError('Unable to create team.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinTeam = async (team: TournamentTeamRecord) => {
    if (!user || !detail) return;
    const myName = profile?.displayName || user.displayName || 'Player';
    if (team.memberNames.includes(myName)) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'userTournaments', detail.id, 'teams', team.id), {
        memberNames: [...team.memberNames, myName],
      });
      setNotice(`Joined team "${team.name}".`);
      await loadDetail(detail.id);
    } catch {
      setError('Only the team captain or organizer can modify roster members.');
    } finally {
      setBusy(false);
    }
  };

  const handleParticipantStatus = async (p: TournamentParticipant, status: 'approved' | 'rejected') => {
    if (!detail) return;
    setBusy(true);
    try {
      await updateDoc(doc(db, 'userTournaments', detail.id, 'participants', p.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await loadDetail(detail.id);
    } catch {
      setError('Unable to update participant status.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateBracket = async () => {
    if (!detail) return;
    setBracketConfirm(false);
    setBusy(true);
    setError(null);
    try {
      const approved = participants.filter((p) => p.status === 'approved');
      const seeds: BracketSeed[] =
        detail.participationType === 'team' && teams.length >= 2
          ? teams.map((t) => ({ id: t.id, name: t.name }))
          : approved.map((p) => ({
              id: p.userId,
              name: p.teamName ? `${p.teamName} (${p.displayName})` : p.displayName,
              avatarUrl: p.avatarUrl,
            }));

      if (seeds.length < 2) {
        throw new Error('At least 2 approved participants (or teams) are required to generate a bracket.');
      }

      const generated = generateBracket(detail.format, seeds);
      const batch = writeBatch(db);
      // Clear previous matches
      matches.forEach((m) => {
        batch.delete(doc(db, 'userTournaments', detail.id, 'matches', m.id));
      });
      generated.forEach((m) => {
        const ref = doc(db, 'userTournaments', detail.id, 'matches', m.matchKey);
        batch.set(ref, {
          ...m,
          tournamentId: detail.id,
          updatedBy: user?.uid || '',
          updatedAt: serverTimestamp(),
        });
      });
      batch.update(doc(db, 'userTournaments', detail.id), {
        status: 'ongoing',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setNotice(`Generated ${generated.length} bracket match(es).`);
      setDetailTab('brackets');
      await loadDetail(detail.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate bracket.');
    } finally {
      setBusy(false);
    }
  };

  const openMatchEditor = (m: TournamentMatchRecord) => {
    setEditingMatch(m);
    setEditScoreA(m.scoreA !== null && m.scoreA !== undefined ? String(m.scoreA) : '');
    setEditScoreB(m.scoreB !== null && m.scoreB !== undefined ? String(m.scoreB) : '');
    setEditWinnerId(m.winnerId || '');
    setEditScheduledAt(m.scheduledAt || '');
    setEditNotes(m.notes || '');
  };

  const handleSaveMatchResult = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !editingMatch || !user) return;
    setBusy(true);
    setError(null);
    try {
      const sA = editScoreA !== '' ? Number(editScoreA) : null;
      const sB = editScoreB !== '' ? Number(editScoreB) : null;
      let winId = editWinnerId || '';
      let winName = '';
      let loseId = '';
      let loseName = '';

      if (!winId && sA !== null && sB !== null && sA !== sB) {
        if (sA > sB && editingMatch.participantAId) {
          winId = editingMatch.participantAId;
        } else if (sB > sA && editingMatch.participantBId) {
          winId = editingMatch.participantBId;
        }
      }

      if (winId && winId === editingMatch.participantAId) {
        winName = editingMatch.participantAName;
        loseId = editingMatch.participantBId || '';
        loseName = editingMatch.participantBName;
      } else if (winId && winId === editingMatch.participantBId) {
        winName = editingMatch.participantBName;
        loseId = editingMatch.participantAId || '';
        loseName = editingMatch.participantAName;
      }

      const isCompleted = Boolean(winId) || (sA !== null && sB !== null);
      const batch = writeBatch(db);
      const matchRef = doc(db, 'userTournaments', detail.id, 'matches', editingMatch.id);
      batch.update(matchRef, {
        scoreA: sA,
        scoreB: sB,
        winnerId: winId,
        winnerName: winName,
        scheduledAt: editScheduledAt.trim(),
        notes: editNotes.trim().slice(0, 400),
        status: isCompleted ? 'completed' : 'scheduled',
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      });

      // Auto-advance winner in elimination brackets
      if (winId && editingMatch.nextMatchKey && editingMatch.nextSlot) {
        const nextRef = doc(db, 'userTournaments', detail.id, 'matches', editingMatch.nextMatchKey);
        const slotFields =
          editingMatch.nextSlot === 'A'
            ? { participantAId: winId, participantAName: winName }
            : { participantBId: winId, participantBName: winName };
        batch.update(nextRef, { ...slotFields, updatedAt: serverTimestamp() });
      }

      // Auto-route loser in double elimination
      if (loseId && editingMatch.loserNextMatchKey && editingMatch.loserNextSlot) {
        const loseRef = doc(db, 'userTournaments', detail.id, 'matches', editingMatch.loserNextMatchKey);
        const lSlotFields =
          editingMatch.loserNextSlot === 'A'
            ? { participantAId: loseId, participantAName: loseName }
            : { participantBId: loseId, participantBName: loseName };
        batch.update(loseRef, { ...lSlotFields, updatedAt: serverTimestamp() });
      }

      await batch.commit();
      setEditingMatch(null);
      setNotice('Match result saved and bracket updated.');
      await loadDetail(detail.id);
    } catch {
      setError('Unable to save match result.');
    } finally {
      setBusy(false);
    }
  };

  const handlePostUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !user) return;
    setBusy(true);
    try {
      await addDoc(collection(db, 'userTournaments', detail.id, 'updates'), {
        tournamentId: detail.id,
        authorUid: user.uid,
        authorName: profile?.displayName || user.displayName || 'Organizer',
        title: updTitle.trim().slice(0, 140),
        body: updBody.trim().slice(0, 3000),
        createdAt: serverTimestamp(),
      });
      setUpdTitle('');
      setUpdBody('');
      setNotice('Tournament update posted.');
      await loadDetail(detail.id);
    } catch {
      setError('Unable to post announcement.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelTournament = async () => {
    if (!detail) return;
    setCancelModalOpen(false);
    setBusy(true);
    try {
      await updateDoc(doc(db, 'userTournaments', detail.id), {
        status: 'cancelled',
        cancelReason: cancelReason.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      setNotice('Tournament cancelled.');
      await loadDetail(detail.id);
    } catch {
      setError('Unable to cancel tournament.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !detail) return;
    setBusy(true);
    try {
      await addDoc(collection(db, 'tournamentReports'), {
        tournamentId: detail.id,
        tournamentName: detail.name,
        reporterUid: user.uid,
        reporterName: profile?.displayName || user.displayName || 'Member',
        reason: reportReason.trim().slice(0, 140),
        details: reportDetails.trim().slice(0, 1000),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setReportOpen(false);
      setReportDetails('');
      setNotice('Report submitted to Tournament Managers.');
    } catch {
      setError('Unable to submit report.');
    } finally {
      setBusy(false);
    }
  };

  const handleOversightUpdate = async (t: UserTournament, patch: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      await updateDoc(doc(db, 'userTournaments', t.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      setNotice(msg);
      await loadSettingsAndList();
      if (detail?.id === t.id) await loadDetail(t.id);
    } catch {
      setError('Oversight action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTournament = async () => {
    if (!deleteTarget) return;
    const t = deleteTarget;
    setDeleteTarget(null);
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'userTournaments', t.id));
      setNotice(`Tournament "${t.name}" removed.`);
      if (detail?.id === t.id) {
        navigate('/tournaments');
      } else {
        await loadSettingsAndList();
      }
    } catch {
      setError('Unable to remove tournament.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRequireApproval = async () => {
    const next = !platformSettings.requireApproval;
    try {
      await setDoc(
        doc(db, 'platformSettings', 'tournaments'),
        { requireApproval: next, updatedAt: serverTimestamp() },
        { merge: true }
      );
      setPlatformSettings((prev) => ({ ...prev, requireApproval: next }));
      setNotice(`Tournament approval requirement turned ${next ? 'ON' : 'OFF'}.`);
    } catch {
      setError('Unable to update tournament platform settings.');
    }
  };

  const handleResolveReport = async (rep: TournamentReportRecord, status: 'resolved' | 'dismissed') => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'tournamentReports', rep.id), {
        status,
        resolvedBy: user.uid,
        updatedAt: serverTimestamp(),
      });
      setNotice(`Report marked ${status}.`);
      await loadSettingsAndList();
    } catch {
      setError('Unable to update report.');
    }
  };

  // --- DETAIL VIEW ---
  if (tournamentId) {
    if (loading) {
      return (
        <div className="mx-auto max-w-[1440px] px-6 py-20 text-center text-sm text-[#A1A1AA]">
          Loading tournament...
        </div>
      );
    }

    if (!detail) {
      return (
        <div className="mx-auto max-w-lg px-4 py-24 text-center space-y-4">
          <Trophy className="w-10 h-10 text-[#FF1E32] mx-auto" />
          <h1 className="text-2xl font-bold text-white">Tournament Not Found</h1>
          <p className="text-sm text-[#A1A1AA]">
            This tournament may have been removed or requires signing in to view.
          </p>
          <button
            type="button"
            onClick={() => navigate('/tournaments')}
            className="px-5 py-2.5 bg-[#FF1E32] text-white text-sm font-semibold cursor-pointer chamfer-sm"
          >
            Back to Tournaments
          </button>
        </div>
      );
    }

    const isOrganizer = Boolean(user && detail.organizerUid === user.uid);
    const canManage = isOrganizer || isTournamentManager;
    const myParticipation = user ? participants.find((p) => p.userId === user.uid) : undefined;
    const approvedCount = participants.filter((p) => p.status === 'approved').length;
    const standings = computeStandings(matches);
    const orgAv = isSafeAvatarUrl(detail.organizerAvatar) ? detail.organizerAvatar : '';

    return (
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-10 space-y-8">
        <button
          type="button"
          onClick={() => navigate('/tournaments')}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#A1A1AA] hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Tournaments
        </button>

        {notice && (
          <div className="bg-emerald-500/10 border border-emerald-500/40 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
          </div>
        )}
        {error && (
          <div className="bg-[#FF1E32]/10 border border-[#FF1E32]/40 px-4 py-3 text-sm text-[#FF1E32] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        {/* Header Banner */}
        <div className="bg-[#111114] border border-white/10 overflow-hidden chamfer-card">
          {detail.bannerUrl && isSafeAvatarUrl(detail.bannerUrl) && (
            <img src={detail.bannerUrl} alt={detail.name} className="w-full h-56 object-cover border-b border-white/10" />
          )}
          <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {detail.featured && (
                  <span className="px-2 py-0.5 text-[10px] border border-amber-400/50 bg-amber-500/15 text-amber-300 inline-flex items-center gap-1">
                    <Star className="w-3 h-3" /> Featured
                  </span>
                )}
                <span className="text-xs font-semibold text-[#FF1E32]">{detail.gameName}</span>
                <span className={`px-2 py-0.5 text-[10px] border uppercase ${statusBadgeClass(detail.status)}`}>
                  {safeStatusLabel(detail.status)}
                </span>
                <span className="text-xs text-[#A1A1AA]">
                  {TOURNAMENT_FORMAT_LABELS[detail.format] || detail.format} · {detail.participationType.toUpperCase()}
                </span>
                {detail.visibility === 'private' && (
                  <span className="px-2 py-0.5 text-[10px] border border-white/20 text-[#A1A1AA]">Private</span>
                )}
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
                {detail.name}
              </h1>
              <button
                type="button"
                onClick={() => navigate(`/profile/${detail.organizerUid}`)}
                className="inline-flex items-center gap-2 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                {orgAv ? (
                  <img src={orgAv} alt="" referrerPolicy="no-referrer" className="w-6 h-6 rounded-full object-cover" />
                ) : (
                  <UserIcon className="w-4 h-4" />
                )}
                <span>Organized by <span className="text-white font-medium">{detail.organizerName}</span></span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {detail.status === 'open' && !myParticipation && (
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      navigate('/auth');
                      return;
                    }
                    setRegOpen(true);
                  }}
                  className="px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
                >
                  Register Now
                </button>
              )}
              {myParticipation && myParticipation.status !== 'withdrawn' && detail.status === 'open' && (
                <button
                  type="button"
                  onClick={() => setWithdrawConfirm(true)}
                  className="px-4 py-2 border border-white/20 hover:border-[#FF1E32] text-xs text-white cursor-pointer"
                >
                  Withdraw ({myParticipation.status})
                </button>
              )}
              {user && !isOrganizer && (
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/15 hover:border-[#FF1E32] text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  <Flag className="w-3.5 h-3.5" /> Report
                </button>
              )}
            </div>
          </div>
          {detail.cancelReason && (
            <div className="px-6 sm:px-8 pb-6 text-xs text-[#FF1E32]">
              Cancellation Reason: {detail.cancelReason}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'participants', label: `Participants (${participants.filter((p) => p.status !== 'withdrawn').length}/${detail.maxParticipants})` },
              ...(detail.participationType === 'team' ? [{ id: 'teams' as DetailTab, label: `Teams (${teams.length})` }] : []),
              { id: 'brackets', label: `Brackets & Schedule (${matches.length})` },
              { id: 'standings', label: 'Standings' },
              { id: 'updates', label: `Updates (${updates.length})` },
              ...(canManage ? [{ id: 'manage' as DetailTab, label: 'Manage' }] : []),
            ] as Array<{ id: DetailTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDetailTab(t.id)}
              className={`px-4 py-2 text-xs font-semibold cursor-pointer ${
                detailTab === t.id
                  ? 'bg-[#FF1E32] text-white chamfer-sm'
                  : 'bg-[#111114] border border-white/10 text-[#A1A1AA] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab bodies */}
        {detailTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 space-y-6">
              <div className="bg-[#111114] border border-white/10 p-6 space-y-3">
                <h2 className="text-base font-semibold text-white">About this Tournament</h2>
                <p className="text-sm text-[#D4D4D8] whitespace-pre-line leading-relaxed">{detail.description}</p>
              </div>
              {detail.rules && (
                <div className="bg-[#111114] border border-white/10 p-6 space-y-3">
                  <h2 className="text-base font-semibold text-white">Official Rules</h2>
                  <p className="text-sm text-[#A1A1AA] whitespace-pre-line leading-relaxed">{detail.rules}</p>
                </div>
              )}
              {detail.scheduleNotes && (
                <div className="bg-[#111114] border border-white/10 p-6 space-y-3">
                  <h2 className="text-base font-semibold text-white">Schedule Notes</h2>
                  <p className="text-sm text-[#A1A1AA] whitespace-pre-line leading-relaxed">{detail.scheduleNotes}</p>
                </div>
              )}
            </div>
            <div className="lg:col-span-4 space-y-4">
              <div className="bg-[#111114] border border-white/10 p-6 space-y-3 text-sm">
                <p className="text-xs uppercase tracking-widest text-[#FF1E32] font-semibold">Event Info</p>
                <div className="flex justify-between">
                  <span className="text-[#A1A1AA]">Date</span>
                  <span className="text-white">{detail.tournamentDate} ({detail.timezone})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#A1A1AA]">Registration</span>
                  <span className="text-white text-end">
                    {detail.registrationOpenAt || 'Open'} — {detail.registrationCloseAt || 'Until full'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#A1A1AA]">Approved</span>
                  <span className="text-white tabular-nums">{approvedCount} / {detail.maxParticipants}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#A1A1AA]">Min Required</span>
                  <span className="text-white tabular-nums">{detail.minParticipants}</span>
                </div>
              </div>
              <div className="bg-[#111114] border border-white/10 p-5 text-xs text-[#A1A1AA]">
                All tournaments on PRIME ESPORT are strictly skill-based competitive events with no gambling, betting, or wagering.
              </div>
            </div>
          </div>
        )}

        {detailTab === 'participants' && (
          <div className="bg-[#111114] border border-white/10 p-6">
            <h2 className="text-lg font-semibold text-white mb-4">Participants</h2>
            {participants.length === 0 ? (
              <p className="text-sm text-[#A1A1AA]">No participants have registered yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {participants.map((p) => {
                  const av = isSafeAvatarUrl(p.avatarUrl) ? p.avatarUrl : '';
                  return (
                    <div key={p.id} className="bg-[#050505] border border-white/10 p-4 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/profile/${p.userId}`)}
                        className="flex items-center gap-3 text-start cursor-pointer min-w-0"
                      >
                        {av ? (
                          <img src={av} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0" />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-[#111114] border border-white/15 flex items-center justify-center shrink-0">
                            <UserIcon className="w-4 h-4 text-[#71717A]" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{p.displayName}</p>
                          <p className="text-xs text-[#A1A1AA] truncate">
                            {p.inGameId}{p.teamName ? ` · ${p.teamName}` : ''}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`px-2 py-0.5 text-[10px] border capitalize ${statusBadgeClass(p.status === 'approved' ? 'open' : p.status === 'rejected' ? 'rejected' : 'pending_approval')}`}>
                          {p.status}
                        </span>
                        {canManage && p.status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleParticipantStatus(p, 'approved')}
                              className="px-2 py-1 bg-emerald-600 text-white text-[10px] cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleParticipantStatus(p, 'rejected')}
                              className="px-2 py-1 bg-[#FF1E32] text-white text-[10px] cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {detailTab === 'teams' && (
          <div className="space-y-5">
            {user && (
              <form onSubmit={handleCreateTeam} className="bg-[#111114] border border-white/10 p-5 flex flex-wrap gap-3">
                <input
                  required
                  minLength={2}
                  maxLength={80}
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="New team name..."
                  className="flex-1 min-w-[200px] bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2 text-sm text-white outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
                >
                  Create Team
                </button>
              </form>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {teams.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">No teams registered yet.</p>
              ) : (
                teams.map((tm) => (
                  <div key={tm.id} className="bg-[#111114] border border-white/10 p-5 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="text-base font-semibold text-white">{tm.name}</h3>
                        <p className="text-xs text-[#A1A1AA]">Captain: {tm.captainName}</p>
                      </div>
                      {user && (canManage || tm.captainUid === user.uid) && (
                        <button
                          type="button"
                          onClick={() => void handleJoinTeam(tm)}
                          className="text-xs text-[#FF1E32] hover:underline cursor-pointer"
                        >
                          Add Self
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-[#D4D4D8]">
                      Members: {(tm.memberNames || []).join(', ') || 'None yet'}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {detailTab === 'brackets' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-white">Brackets &amp; Match Schedule</h2>
              {canManage && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setBracketConfirm(true)}
                  className="px-4 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
                >
                  {matches.length > 0 ? 'Regenerate Bracket' : 'Generate Bracket'}
                </button>
              )}
            </div>

            {matches.length === 0 ? (
              <div className="bg-[#111114] border border-white/10 p-10 text-center text-sm text-[#A1A1AA]">
                No matches generated yet. Once at least 2 participants are approved, the organizer can generate the bracket.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {matches.map((m) => (
                  <div key={m.id} className="bg-[#111114] border border-white/10 p-4 space-y-3">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono text-[#FF1E32]">{m.matchKey}</span>
                      <span className="uppercase text-[#A1A1AA]">
                        {m.groupName || m.stage} · R{m.round}
                      </span>
                    </div>
                    <div className="space-y-2 text-sm">
                      <div className={`flex items-center justify-between px-2.5 py-1.5 bg-[#050505] border ${m.winnerId && m.winnerId === m.participantAId ? 'border-emerald-500/50 text-emerald-300' : 'border-white/10 text-white'}`}>
                        <span className="truncate">{m.participantAName}</span>
                        <span className="font-mono tabular-nums">{m.scoreA ?? '—'}</span>
                      </div>
                      <div className={`flex items-center justify-between px-2.5 py-1.5 bg-[#050505] border ${m.winnerId && m.winnerId === m.participantBId ? 'border-emerald-500/50 text-emerald-300' : 'border-white/10 text-white'}`}>
                        <span className="truncate">{m.participantBName}</span>
                        <span className="font-mono tabular-nums">{m.scoreB ?? '—'}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                      <span>{m.scheduledAt || m.status}</span>
                      {canManage && m.status !== 'bye' && (
                        <button
                          type="button"
                          onClick={() => openMatchEditor(m)}
                          className="text-[#FF1E32] font-semibold hover:underline cursor-pointer"
                        >
                          Edit / Score
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {detailTab === 'standings' && (
          <div className="bg-[#111114] border border-white/10 p-6">
            <h2 className="text-lg font-semibold text-white mb-4">Standings</h2>
            {standings.length === 0 ? (
              <p className="text-sm text-[#A1A1AA]">Standings update automatically as completed match results are recorded.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-start">
                  <thead className="text-xs text-[#A1A1AA] border-b border-white/10">
                    <tr>
                      <th className="py-2 pe-4 text-start">#</th>
                      <th className="py-2 pe-4 text-start">Participant</th>
                      <th className="py-2 pe-3 text-center">P</th>
                      <th className="py-2 pe-3 text-center">W</th>
                      <th className="py-2 pe-3 text-center">L</th>
                      <th className="py-2 pe-3 text-center">D</th>
                      <th className="py-2 text-end">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {standings.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pe-4 font-mono text-[#A1A1AA]">{idx + 1}</td>
                        <td className="py-2.5 pe-4 text-white font-medium">{row.name}</td>
                        <td className="py-2.5 pe-3 text-center tabular-nums">{row.played}</td>
                        <td className="py-2.5 pe-3 text-center tabular-nums text-emerald-300">{row.wins}</td>
                        <td className="py-2.5 pe-3 text-center tabular-nums text-[#A1A1AA]">{row.losses}</td>
                        <td className="py-2.5 pe-3 text-center tabular-nums text-[#A1A1AA]">{row.draws}</td>
                        <td className="py-2.5 text-end font-semibold text-[#FF1E32] tabular-nums">{row.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {detailTab === 'updates' && (
          <div className="space-y-5">
            {canManage && (
              <form onSubmit={handlePostUpdate} className="bg-[#111114] border border-white/10 p-6 space-y-3">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-[#FF1E32]" /> Post Tournament Announcement
                </h3>
                <input
                  required
                  minLength={2}
                  maxLength={140}
                  value={updTitle}
                  onChange={(e) => setUpdTitle(e.target.value)}
                  placeholder="Update title..."
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2 text-sm text-white outline-none"
                />
                <textarea
                  required
                  minLength={2}
                  maxLength={3000}
                  rows={3}
                  value={updBody}
                  onChange={(e) => setUpdBody(e.target.value)}
                  placeholder="Share schedule changes, check-in notes, or results..."
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2 text-sm text-white outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
                >
                  Publish Update
                </button>
              </form>
            )}
            <div className="space-y-3">
              {updates.length === 0 ? (
                <p className="text-sm text-[#A1A1AA]">No announcements posted yet.</p>
              ) : (
                updates.map((u) => (
                  <div key={u.id} className="bg-[#111114] border border-white/10 p-5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-base font-semibold text-white">{u.title}</h4>
                      <span className="text-[11px] text-[#A1A1AA]">{formatTimestamp(u.createdAt)}</span>
                    </div>
                    <p className="text-sm text-[#D4D4D8] whitespace-pre-line">{u.body}</p>
                    <p className="text-[11px] text-[#71717A]">By {u.authorName}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {detailTab === 'manage' && canManage && (
          <div className="bg-[#111114] border border-white/10 p-6 space-y-6">
            <h2 className="text-lg font-semibold text-white">Organizer &amp; Staff Controls</h2>
            <div className="flex flex-wrap gap-3">
              {detail.status === 'open' && (
                <button
                  type="button"
                  onClick={() => void handleOversightUpdate(detail, { status: 'closed' }, 'Registration closed.')}
                  className="px-4 py-2 border border-white/20 text-xs text-white hover:border-[#FF1E32] cursor-pointer"
                >
                  Close Registration
                </button>
              )}
              {detail.status === 'closed' && (
                <button
                  type="button"
                  onClick={() => void handleOversightUpdate(detail, { status: 'open' }, 'Registration reopened.')}
                  className="px-4 py-2 border border-emerald-500/40 text-xs text-emerald-300 cursor-pointer"
                >
                  Reopen Registration
                </button>
              )}
              {detail.status !== 'completed' && detail.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => void handleOversightUpdate(detail, { status: 'completed' }, 'Tournament marked completed.')}
                  className="px-4 py-2 bg-emerald-600 text-xs text-white font-semibold cursor-pointer"
                >
                  Mark Completed
                </button>
              )}
              {detail.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(true)}
                  className="px-4 py-2 bg-[#FF1E32]/15 border border-[#FF1E32]/50 text-[#FF1E32] text-xs font-semibold cursor-pointer"
                >
                  Cancel Tournament
                </button>
              )}
              {isTournamentManager && (
                <>
                  {detail.status === 'pending_approval' && (
                    <button
                      type="button"
                      onClick={() => void handleOversightUpdate(detail, { status: 'open' }, 'Tournament approved!')}
                      className="px-4 py-2 bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Approve Tournament
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void handleOversightUpdate(
                        detail,
                        { featured: !detail.featured },
                        detail.featured ? 'Removed from featured.' : 'Marked as featured!'
                      )
                    }
                    className="px-4 py-2 border border-amber-400/50 text-amber-300 text-xs font-semibold cursor-pointer"
                  >
                    {detail.featured ? 'Unfeature' : 'Feature Tournament'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(detail)}
                    className="px-4 py-2 bg-[#FF1E32] text-white text-xs font-semibold cursor-pointer"
                  >
                    Remove Tournament
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Register Modal */}
        {regOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <form onSubmit={handleRegisterParticipant} className="w-full max-w-md bg-[#111114] border border-white/15 p-6 space-y-4 chamfer-card">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Register for {detail.name}</h2>
                <button type="button" onClick={() => setRegOpen(false)} className="text-[#A1A1AA] hover:text-white cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <input
                required
                maxLength={80}
                placeholder="In-Game ID / Tag"
                value={regInGameId}
                onChange={(e) => setRegInGameId(e.target.value)}
                className="w-full bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none"
              />
              {detail.participationType === 'team' && (
                <input
                  maxLength={80}
                  placeholder="Team Name"
                  value={regTeamName}
                  onChange={(e) => setRegTeamName(e.target.value)}
                  className="w-full bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none"
                />
              )}
              <label className="flex items-start gap-2 text-xs text-[#A1A1AA] cursor-pointer">
                <input type="checkbox" checked={regConsent} onChange={(e) => setRegConsent(e.target.checked)} className="mt-0.5 accent-[#FF1E32]" />
                <span>I agree to follow the tournament rules and fair-play policy.</span>
              </label>
              <button type="submit" disabled={busy} className="w-full py-2.5 bg-[#FF1E32] text-white text-sm font-semibold chamfer-sm cursor-pointer">
                Submit Registration
              </button>
            </form>
          </div>
        )}

        {/* Match Editor Modal */}
        {editingMatch && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <form onSubmit={handleSaveMatchResult} className="w-full max-w-md bg-[#111114] border border-white/15 p-6 space-y-4 chamfer-card">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Update Match {editingMatch.matchKey}</h2>
                <button type="button" onClick={() => setEditingMatch(null)} className="text-[#A1A1AA] hover:text-white cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1 truncate">{editingMatch.participantAName}</label>
                  <input type="number" value={editScoreA} onChange={(e) => setEditScoreA(e.target.value)} placeholder="Score" className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
                </div>
                <div>
                  <label className="block text-xs text-[#A1A1AA] mb-1 truncate">{editingMatch.participantBName}</label>
                  <input type="number" value={editScoreB} onChange={(e) => setEditScoreB(e.target.value)} placeholder="Score" className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
                </div>
              </div>
              <select value={editWinnerId} onChange={(e) => setEditWinnerId(e.target.value)} className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white">
                <option value="">Auto-detect winner from scores (or TBD)</option>
                {editingMatch.participantAId && <option value={editingMatch.participantAId}>{editingMatch.participantAName}</option>}
                {editingMatch.participantBId && <option value={editingMatch.participantBId}>{editingMatch.participantBName}</option>}
              </select>
              <input value={editScheduledAt} onChange={(e) => setEditScheduledAt(e.target.value)} placeholder="Schedule (e.g. Oct 12, 18:00 UTC)" className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              <input value={editNotes} onChange={(e) => setEditNotes(e.target.value)} placeholder="Match note (optional)" className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              <button type="submit" disabled={busy} className="w-full py-2.5 bg-[#FF1E32] text-white text-sm font-semibold chamfer-sm cursor-pointer">
                Save Result
              </button>
            </form>
          </div>
        )}

        {/* Report Modal */}
        {reportOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <form onSubmit={handleSubmitReport} className="w-full max-w-md bg-[#111114] border border-white/15 p-6 space-y-4 chamfer-card">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Report Tournament</h2>
                <button type="button" onClick={() => setReportOpen(false)} className="text-[#A1A1AA] hover:text-white cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <select value={reportReason} onChange={(e) => setReportReason(e.target.value)} className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white">
                <option>Misleading information or scam risk</option>
                <option>Prohibited gambling or betting</option>
                <option>Harassment or abusive rules</option>
                <option>Disputed match results</option>
                <option>Other violation</option>
              </select>
              <textarea rows={3} maxLength={1000} value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} placeholder="Additional context for Tournament Managers..." className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              <button type="submit" disabled={busy} className="w-full py-2.5 bg-[#FF1E32] text-white text-sm font-semibold chamfer-sm cursor-pointer">
                Submit Report
              </button>
            </form>
          </div>
        )}

        {/* Cancel Tournament Modal */}
        {cancelModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md bg-[#111114] border border-[#FF1E32]/40 p-6 space-y-4 chamfer-card">
              <h2 className="text-lg font-semibold text-white">Cancel Tournament</h2>
              <textarea rows={3} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Provide a clear cancellation reason for participants..." className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCancelModalOpen(false)} className="px-4 py-2 border border-white/15 text-xs text-white cursor-pointer">Keep Open</button>
                <button type="button" onClick={() => void handleCancelTournament()} className="px-4 py-2 bg-[#FF1E32] text-xs text-white font-semibold cursor-pointer">Confirm Cancel</button>
              </div>
            </div>
          </div>
        )}

        <ConfirmModal open={withdrawConfirm} title="Withdraw from Tournament" description="Are you sure you want to withdraw your registration?" confirmLabel="Withdraw" destructive onConfirm={() => void handleWithdraw()} onCancel={() => setWithdrawConfirm(false)} />
        <ConfirmModal open={bracketConfirm} title="Generate Bracket" description={`Generate a ${TOURNAMENT_FORMAT_LABELS[detail.format]} bracket from approved participants? Existing matches will be replaced.`} confirmLabel="Generate" onConfirm={() => void handleGenerateBracket()} onCancel={() => setBracketConfirm(false)} />
        <ConfirmModal open={Boolean(deleteTarget)} title="Remove Tournament" description={`Permanently remove "${deleteTarget?.name || ''}" from the platform?`} confirmLabel="Remove" destructive onConfirm={() => void handleDeleteTournament()} onCancel={() => setDeleteTarget(null)} />
      </div>
    );
  }

  // --- BROWSE & OVERSIGHT LIST VIEW ---
  const filteredList = tournaments.filter((t) => {
    const q = searchQuery.trim().toLowerCase();
    if (q && !t.name.toLowerCase().includes(q) && !t.gameName.toLowerCase().includes(q)) return false;
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (formatFilter !== 'all' && t.format !== formatFilter) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#FF1E32] mb-1">
            Community Competitive Platform
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
            User-Created Tournaments
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1 max-w-2xl">
            Host or join skill-based tournaments with brackets, schedules, team rosters, standings, and verified staff oversight. No gambling or betting allowed.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {isTournamentManager && (
            <button
              type="button"
              onClick={() => setListView(listView === 'oversight' ? 'browse' : 'oversight')}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold cursor-pointer ${
                listView === 'oversight'
                  ? 'bg-amber-500/20 border border-amber-400/60 text-amber-300'
                  : 'bg-[#111114] border border-white/15 text-white hover:border-[#FF1E32]'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              {listView === 'oversight' ? 'Back to Browse' : `Staff Oversight (${reports.filter((r) => r.status === 'open').length})`}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (!user) {
                navigate('/auth');
                return;
              }
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Create Tournament
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
        </div>
      )}
      {error && (
        <div className="bg-[#FF1E32]/10 border border-[#FF1E32]/40 px-4 py-3 text-sm text-[#FF1E32] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {listView === 'oversight' && isTournamentManager ? (
        <div className="space-y-6">
          <div className="bg-[#111114] border border-white/10 p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">Tournament Approval Requirement</h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                When enabled, new user-created tournaments require Owner or Tournament Manager approval before opening.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleRequireApproval()}
              className={`px-4 py-2 text-xs font-semibold cursor-pointer ${
                platformSettings.requireApproval
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#050505] border border-white/20 text-[#A1A1AA]'
              }`}
            >
              {platformSettings.requireApproval ? 'Approval Required: ON' : 'Approval Required: OFF'}
            </button>
          </div>

          <div className="bg-[#111114] border border-white/10 p-6 space-y-4">
            <h2 className="text-base font-semibold text-white">Tournament Reports Queue ({reports.length})</h2>
            {reports.length === 0 ? (
              <p className="text-sm text-[#A1A1AA]">No tournament reports submitted.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {reports.map((r) => (
                  <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-white">
                        {r.tournamentName} — <span className="text-[#FF1E32]">{r.reason}</span>
                      </p>
                      <p className="text-xs text-[#A1A1AA]">
                        Reported by {r.reporterName} · Status: {r.status} {r.details ? `· "${r.details}"` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => navigate(`/tournaments/${r.tournamentId}`)} className="px-2.5 py-1 border border-white/15 text-xs text-white cursor-pointer">Open</button>
                      {r.status === 'open' && (
                        <>
                          <button type="button" onClick={() => void handleResolveReport(r, 'resolved')} className="px-2.5 py-1 bg-emerald-600 text-xs text-white cursor-pointer">Resolve</button>
                          <button type="button" onClick={() => void handleResolveReport(r, 'dismissed')} className="px-2.5 py-1 border border-white/15 text-xs text-[#A1A1AA] cursor-pointer">Dismiss</button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#111114] border border-white/10 p-6 space-y-3">
            <h2 className="text-base font-semibold text-white">Pending &amp; Active Tournaments Moderation</h2>
            <div className="divide-y divide-white/10">
              {tournaments.map((t) => (
                <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-white">{t.name} <span className="text-xs text-[#A1A1AA]">({t.gameName})</span></p>
                    <p className="text-xs text-[#A1A1AA]">By {t.organizerName} · {safeStatusLabel(t.status)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => navigate(`/tournaments/${t.id}`)} className="px-2.5 py-1 border border-white/15 text-xs text-white cursor-pointer">View</button>
                    {t.status === 'pending_approval' && (
                      <button type="button" onClick={() => void handleOversightUpdate(t, { status: 'open' }, 'Approved tournament.')} className="px-2.5 py-1 bg-emerald-600 text-xs text-white cursor-pointer">Approve</button>
                    )}
                    <button type="button" onClick={() => void handleOversightUpdate(t, { featured: !t.featured }, 'Updated featured flag.')} className="px-2.5 py-1 border border-amber-400/40 text-xs text-amber-300 cursor-pointer">
                      {t.featured ? 'Unfeature' : 'Feature'}
                    </button>
                    {(isAdmin || isTournamentManager) && (
                      <button type="button" onClick={() => setDeleteTarget(t)} className="p-1.5 text-[#FF1E32] hover:bg-[#FF1E32]/10 cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2 relative">
              <Search className="w-4 h-4 text-[#71717A] absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tournaments or games..."
                className="w-full bg-[#111114] border border-white/15 focus:border-[#FF1E32] ps-9 pe-3 py-2.5 text-sm text-white outline-none"
              />
            </div>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="bg-[#111114] border border-white/15 px-3 py-2.5 text-sm text-white">
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="ongoing">Ongoing</option>
              <option value="completed">Completed</option>
              <option value="pending_approval">Pending Approval</option>
            </select>
            <select value={formatFilter} onChange={(e) => setFormatFilter(e.target.value)} className="bg-[#111114] border border-white/15 px-3 py-2.5 text-sm text-white">
              <option value="all">All Formats</option>
              {FORMAT_OPTIONS.map((f) => (
                <option key={f} value={f}>{TOURNAMENT_FORMAT_LABELS[f]}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="py-16 text-center text-sm text-[#A1A1AA]">Loading tournaments...</div>
          ) : filteredList.length === 0 ? (
            <div className="bg-[#111114] border border-white/10 p-12 text-center space-y-3">
              <Swords className="w-8 h-8 text-[#FF1E32] mx-auto" />
              <h2 className="text-lg font-semibold text-white">No tournaments found</h2>
              <p className="text-sm text-[#A1A1AA]">Be the first to host a community tournament on PRIME ESPORT.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredList.map((t) => {
                const orgAv = isSafeAvatarUrl(t.organizerAvatar) ? t.organizerAvatar : '';
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => navigate(`/tournaments/${t.id}`)}
                    className="bg-[#111114] border border-white/10 hover:border-[#FF1E32]/60 text-start overflow-hidden chamfer-card flex flex-col transition-colors cursor-pointer"
                  >
                    {t.bannerUrl && isSafeAvatarUrl(t.bannerUrl) ? (
                      <img src={t.bannerUrl} alt={t.name} className="w-full h-36 object-cover border-b border-white/10" />
                    ) : (
                      <div className="w-full h-24 bg-[#0B0B0D] border-b border-white/10 flex items-center justify-center">
                        <Trophy className="w-7 h-7 text-[#FF1E32]/70" />
                      </div>
                    )}
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-[10px]">
                          {t.featured && <Star className="w-3.5 h-3.5 text-amber-400" />}
                          <span className="text-[#FF1E32] font-semibold uppercase">{t.gameName}</span>
                          <span className={`px-1.5 py-0.5 border uppercase ${statusBadgeClass(t.status)}`}>
                            {safeStatusLabel(t.status)}
                          </span>
                        </div>
                        <h3 className="text-lg font-semibold text-white line-clamp-1">{t.name}</h3>
                        <p className="text-xs text-[#A1A1AA] line-clamp-2">{t.description}</p>
                      </div>
                      <div className="flex items-center justify-between pt-3 border-t border-white/10 text-[11px] text-[#A1A1AA]">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          {orgAv ? (
                            <img src={orgAv} alt="" referrerPolicy="no-referrer" className="w-5 h-5 rounded-full object-cover" />
                          ) : (
                            <UserIcon className="w-3.5 h-3.5" />
                          )}
                          {t.organizerName}
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          <Calendar className="w-3 h-3" /> {t.tournamentDate}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Create Tournament Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm overflow-y-auto">
          <form onSubmit={handleCreateTournament} className="w-full max-w-2xl bg-[#111114] border border-white/15 p-6 sm:p-8 space-y-4 chamfer-card my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="text-xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
                Create Tournament
              </h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-[#A1A1AA] hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <input required minLength={3} maxLength={140} placeholder="Tournament Name" value={formName} onChange={(e) => setFormName(e.target.value)} className="bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none" />
              <input required minLength={2} maxLength={80} placeholder="Game Title (e.g. Valorant)" value={formGame} onChange={(e) => setFormGame(e.target.value)} className="bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none" />
            </div>

            <textarea required minLength={10} maxLength={3000} rows={3} placeholder="Tournament description..." value={formDesc} onChange={(e) => setFormDesc(e.target.value)} className="w-full bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none" />

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/15 text-xs text-white cursor-pointer hover:border-[#FF1E32]">
                <Upload className="w-3.5 h-3.5" />
                {bannerUploading ? 'Uploading...' : 'Upload Banner Image'}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleBannerUpload} className="hidden" />
              </label>
              {formBanner && <span className="text-xs text-emerald-400">Banner attached</span>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select value={formFormat} onChange={(e) => setFormFormat(e.target.value as UserTournamentFormat)} className="bg-[#050505] border border-white/15 px-3 py-2.5 text-sm text-white">
                {FORMAT_OPTIONS.map((f) => (
                  <option key={f} value={f}>{TOURNAMENT_FORMAT_LABELS[f]}</option>
                ))}
              </select>
              <select value={formParticipation} onChange={(e) => setFormParticipation(e.target.value as 'solo' | 'team')} className="bg-[#050505] border border-white/15 px-3 py-2.5 text-sm text-white">
                <option value="solo">Solo Players</option>
                <option value="team">Teams</option>
              </select>
              <select value={formVisibility} onChange={(e) => setFormVisibility(e.target.value as 'public' | 'private')} className="bg-[#050505] border border-white/15 px-3 py-2.5 text-sm text-white">
                <option value="public">Public</option>
                <option value="private">Private (Link Only)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="text-[#A1A1AA] block mb-1">Min Players</label>
                <input type="number" min={2} max={256} value={formMinP} onChange={(e) => setFormMinP(Number(e.target.value))} className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="text-[#A1A1AA] block mb-1">Max Players</label>
                <input type="number" min={2} max={256} value={formMaxP} onChange={(e) => setFormMaxP(Number(e.target.value))} className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="text-[#A1A1AA] block mb-1">Tournament Date</label>
                <input type="date" required value={formDate} onChange={(e) => setFormDate(e.target.value)} className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="text-[#A1A1AA] block mb-1">Timezone</label>
                <input value={formTimezone} onChange={(e) => setFormTimezone(e.target.value)} placeholder="UTC" className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-[#A1A1AA] block mb-1">Reg Opens</label>
                <input type="date" value={formRegOpen} onChange={(e) => setFormRegOpen(e.target.value)} className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="text-[#A1A1AA] block mb-1">Reg Closes</label>
                <input type="date" value={formRegClose} onChange={(e) => setFormRegClose(e.target.value)} className="w-full bg-[#050505] border border-white/15 px-3 py-2 text-sm text-white" />
              </div>
            </div>

            <textarea rows={3} maxLength={4000} placeholder="Rules & fair-play guidelines..." value={formRules} onChange={(e) => setFormRules(e.target.value)} className="w-full bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none" />
            <input maxLength={1500} placeholder="Schedule notes (optional)" value={formScheduleNotes} onChange={(e) => setFormScheduleNotes(e.target.value)} className="w-full bg-[#050505] border border-white/15 px-3.5 py-2.5 text-sm text-white outline-none" />

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 border border-white/15 text-sm text-[#A1A1AA] cursor-pointer">Cancel</button>
              <button type="submit" disabled={busy || bannerUploading} className="px-6 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-50">
                {busy ? 'Creating...' : 'Create Tournament'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal open={Boolean(deleteTarget)} title="Remove Tournament" description={`Permanently remove "${deleteTarget?.name || ''}"?`} confirmLabel="Remove" destructive onConfirm={() => void handleDeleteTournament()} onCancel={() => setDeleteTarget(null)} />
    </div>
  );
}
