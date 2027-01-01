import { useEffect, useState, FormEvent } from 'react';
import {
  collection,
  getDocs,
  addDoc,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { Trophy, Users, Swords, CheckCircle2, X, Mail } from 'lucide-react';
import { db, OperationType, handleFirestoreError } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import {
  TournamentItem,
  EsportsTeam,
  EsportsTeamMember,
  CompetitionItem,
} from '../lib/types';
import { EnquiryModal } from '../components/EnquiryModal';

type Tab = 'tournaments' | 'teams' | 'competitions';

export function EsportsPage() {
  const { user, navigate } = useApp();
  const initialTab = (): Tab => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tab');
    if (t === 'teams' || t === 'competitions' || t === 'tournaments') return t;
    return 'tournaments';
  };

  const [tab, setTab] = useState<Tab>(initialTab);
  const [tournaments, setTournaments] = useState<TournamentItem[]>([]);
  const [teams, setTeams] = useState<EsportsTeam[]>([]);
  const [teamMembers, setTeamMembers] = useState<Record<string, EsportsTeamMember[]>>({});
  const [competitions, setCompetitions] = useState<CompetitionItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Registration modal state
  const [regTarget, setRegTarget] = useState<{
    type: 'tournament' | 'competition';
    id: string;
    title: string;
  } | null>(null);
  const [participantName, setParticipantName] = useState('');
  const [inGameId, setInGameId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [regNotice, setRegNotice] = useState<string | null>(null);
  const [regError, setRegError] = useState<string | null>(null);
  const [esportsEnquiryOpen, setEsportsEnquiryOpen] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [tSnap, teamSnap, compSnap] = await Promise.allSettled([
          getDocs(query(collection(db, 'tournaments'), where('status', '!=', 'draft'), limit(40))),
          getDocs(query(collection(db, 'esportsTeams'), where('status', '==', 'active'), limit(40))),
          getDocs(query(collection(db, 'competitions'), where('status', '!=', 'draft'), limit(40))),
        ]);
        if (!active) return;
        if (tSnap.status === 'fulfilled') {
          setTournaments(
            tSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TournamentItem, 'id'>) }))
          );
        }
        if (teamSnap.status === 'fulfilled') {
          const loadedTeams = teamSnap.value.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EsportsTeam, 'id'>),
          }));
          setTeams(loadedTeams);
          // Fetch approved roster members for active teams
          const memberMap: Record<string, EsportsTeamMember[]> = {};
          await Promise.all(
            loadedTeams.map(async (team) => {
              try {
                const ms = await getDocs(
                  query(
                    collection(db, 'esportsTeams', team.id, 'members'),
                    where('approved', '==', true),
                    limit(20)
                  )
                );
                memberMap[team.id] = ms.docs.map((m) => ({
                  id: m.id,
                  ...(m.data() as Omit<EsportsTeamMember, 'id'>),
                }));
              } catch {
                memberMap[team.id] = [];
              }
            })
          );
          if (active) setTeamMembers(memberMap);
        }
        if (compSnap.status === 'fulfilled') {
          setCompetitions(
            compSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CompetitionItem, 'id'>) }))
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const openRegistration = (type: 'tournament' | 'competition', id: string, title: string) => {
    setRegNotice(null);
    setRegError(null);
    if (!user) {
      navigate('/auth');
      return;
    }
    setParticipantName(user.displayName || '');
    setInGameId('');
    setTeamName('');
    setPrivacyConsent(false);
    setRegTarget({ type, id, title });
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !regTarget) return;
    if (!privacyConsent) {
      setRegError('Please accept the registration privacy consent before submitting.');
      return;
    }
    setSubmitting(true);
    setRegError(null);
    try {
      await addDoc(collection(db, 'registrations'), {
        userId: user.uid,
        targetType: regTarget.type,
        targetId: regTarget.id,
        targetTitle: regTarget.title,
        participantName: participantName.trim().slice(0, 100),
        inGameId: inGameId.trim().slice(0, 80),
        teamName: teamName.trim().slice(0, 100),
        status: 'pending',
        privacyConsent: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setRegNotice(`Your registration for "${regTarget.title}" has been submitted for moderator review.`);
      setRegTarget(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, 'registrations');
      } catch {
        setRegError('Registration could not be saved. Verify your account email is verified and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="border-b border-white/10 bg-[#0B0B0D]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#FF1E32] mb-2">
            Dedicated Division
          </p>
          <h1
            className="text-4xl sm:text-5xl font-bold italic uppercase tracking-tight text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Esports Division
          </h1>
          <p className="mt-3 text-base text-[#A1A1AA] max-w-2xl leading-relaxed">
            Competitive operations across Gaming Tournaments, Gaming Teams, and Esports Competitions. Strictly skill-based with no gambling, betting, or wagering features.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-2">
            {[
              { id: 'tournaments' as Tab, label: 'Gaming Tournaments', icon: Trophy },
              { id: 'teams' as Tab, label: 'Gaming Teams', icon: Users },
              { id: 'competitions' as Tab, label: 'Esports Competitions', icon: Swords },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap chamfer-sm ${
                    active
                      ? 'bg-[#FF1E32] text-white'
                      : 'bg-[#111114] text-[#A1A1AA] border border-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigate('/tournaments')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap chamfer-sm bg-[#050505] text-[#FF1E32] border border-[#FF1E32]/60 hover:bg-[#FF1E32] hover:text-white"
            >
              <Trophy className="w-4 h-4" />
              <span>User-Created Tournaments</span>
            </button>
            <button
              type="button"
              onClick={() => setEsportsEnquiryOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap chamfer-sm bg-[#111114] text-white border border-white/15 hover:border-[#FF1E32]"
            >
              <Mail className="w-4 h-4 text-[#FF1E32]" />
              <span>Esports Division Enquiry</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-14">
        {regNotice && (
          <div className="mb-8 flex items-start gap-3 bg-[#111114] border border-emerald-500/40 p-4 text-sm text-white">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p>{regNotice}</p>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="mt-1 text-xs font-semibold text-[#FF1E32] hover:underline cursor-pointer"
              >
                View status in My Esports Dashboard
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[0, 1].map((i) => (
              <div key={i} className="h-48 bg-[#111114] border border-white/10 animate-pulse" />
            ))}
          </div>
        ) : tab === 'tournaments' ? (
          tournaments.length === 0 ? (
            <div className="bg-[#111114] border border-white/10 p-12 text-center">
              <Trophy className="w-8 h-8 text-[#FF1E32] mx-auto mb-3" />
              <h2 className="text-lg font-semibold text-white">No active tournaments yet</h2>
              <p className="mt-2 text-sm text-[#A1A1AA] max-w-md mx-auto">
                Tournament listings, rules, and registration windows appear here once published by esports administrators.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {tournaments.map((tItem) => (
                <div key={tItem.id} className="bg-[#111114] border border-white/10 p-7 chamfer-card flex flex-col justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA] mb-2">
                      <span className="text-[#FF1E32] font-medium">{tItem.gameTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{tItem.status}</span>
                    </div>
                    <h2 className="text-xl font-semibold text-white">{tItem.title}</h2>
                    <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">{tItem.description}</p>
                    {(tItem.registrationOpenDate || tItem.registrationCloseDate) && (
                      <p className="mt-4 text-xs text-[#A1A1AA] tabular-nums">
                        Registration: {tItem.registrationOpenDate || 'TBA'} — {tItem.registrationCloseDate || 'TBA'}
                      </p>
                    )}
                    {tItem.eligibility && (
                      <p className="mt-2 text-xs text-[#A1A1AA]">Eligibility: {tItem.eligibility}</p>
                    )}
                    {tItem.rules && (
                      <details className="mt-4 text-xs text-[#A1A1AA]">
                        <summary className="cursor-pointer text-white font-medium">View Rules</summary>
                        <p className="mt-2 whitespace-pre-line leading-relaxed">{tItem.rules}</p>
                      </details>
                    )}
                  </div>
                  {tItem.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => openRegistration('tournament', tItem.id, tItem.title)}
                      className="mt-6 self-start px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer transition-colors"
                    >
                      Register
                    </button>
                  )}
                </div>
              ))}
            </div>
          )
        ) : tab === 'teams' ? (
          teams.length === 0 ? (
            <div className="bg-[#111114] border border-white/10 p-12 text-center">
              <Users className="w-8 h-8 text-[#FF1E32] mx-auto mb-3" />
              <h2 className="text-lg font-semibold text-white">No active gaming teams listed yet</h2>
              <p className="mt-2 text-sm text-[#A1A1AA] max-w-md mx-auto">
                Official team profiles and approved rosters appear here once configured by administrators.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {teams.map((team) => {
                const roster = teamMembers[team.id] || [];
                return (
                  <div key={team.id} className="bg-[#111114] border border-white/10 p-7 chamfer-card">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="text-xs text-[#FF1E32] font-medium mb-1">{team.gameCategory}</p>
                        <h2 className="text-xl font-semibold text-white">{team.name}</h2>
                        {team.managerName && (
                          <p className="text-xs text-[#A1A1AA] mt-1">Manager: {team.managerName}</p>
                        )}
                      </div>
                      {team.logoUrl && (
                        <img
                          src={team.logoUrl}
                          alt={team.name}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 object-contain border border-white/10 p-1"
                        />
                      )}
                    </div>
                    {team.description && (
                      <p className="mt-3 text-sm text-[#A1A1AA] leading-relaxed">{team.description}</p>
                    )}
                    <div className="mt-5 pt-4 border-t border-white/10">
                      <h3 className="text-xs font-semibold text-white mb-2">Approved Roster</h3>
                      {roster.length === 0 ? (
                        <p className="text-xs text-[#A1A1AA]">No approved member profiles published yet.</p>
                      ) : (
                        <ul className="space-y-1.5 text-sm">
                          {roster.map((m) => (
                            <li key={m.id} className="flex items-center justify-between text-[#A1A1AA]">
                              <span className="text-white font-medium">{m.gamerTag}</span>
                              <span className="text-xs">{m.role}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : competitions.length === 0 ? (
          <div className="bg-[#111114] border border-white/10 p-12 text-center">
            <Swords className="w-8 h-8 text-[#FF1E32] mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-white">No active competitions yet</h2>
            <p className="mt-2 text-sm text-[#A1A1AA] max-w-md mx-auto">
              Verified competition listings and official standings appear here once published by moderators.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {competitions.map((comp) => (
              <div key={comp.id} className="bg-[#111114] border border-white/10 p-7 chamfer-card flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA] mb-2">
                    <span className="text-[#FF1E32] font-medium">{comp.gameTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{comp.status}</span>
                  </div>
                  <h2 className="text-xl font-semibold text-white">{comp.title}</h2>
                  <p className="mt-2 text-sm text-[#A1A1AA] leading-relaxed">{comp.description}</p>
                  {comp.format && <p className="mt-3 text-xs text-[#A1A1AA]">Format: {comp.format}</p>}
                  {comp.standingsNote && (
                    <div className="mt-4 pt-4 border-t border-white/10">
                      <p className="text-xs font-semibold text-white mb-1">Verified Standings</p>
                      <p className="text-xs text-[#A1A1AA] whitespace-pre-line">{comp.standingsNote}</p>
                    </div>
                  )}
                </div>
                {comp.status === 'open' && (
                  <button
                    type="button"
                    onClick={() => openRegistration('competition', comp.id, comp.title)}
                    className="mt-6 self-start px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer transition-colors"
                  >
                    Register
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Registration Modal */}
      {regTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-[#111114] border border-white/15 p-6 sm:p-8 chamfer-card">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-xs text-[#FF1E32] font-semibold uppercase">{regTarget.type} Registration</p>
                <h2 className="text-xl font-semibold text-white mt-0.5">{regTarget.title}</h2>
              </div>
              <button
                type="button"
                onClick={() => setRegTarget(null)}
                className="text-[#A1A1AA] hover:text-white p-1 cursor-pointer"
                aria-label="Close registration modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Participant Name</label>
                <input
                  required
                  value={participantName}
                  onChange={(e) => setParticipantName(e.target.value)}
                  maxLength={100}
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">In-Game Identifier</label>
                <input
                  required
                  value={inGameId}
                  onChange={(e) => setInGameId(e.target.value)}
                  maxLength={80}
                  placeholder="PlayerTag#1234"
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">Team Name (Optional)</label>
                <input
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  maxLength={100}
                  className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white outline-none"
                />
              </div>
              <label className="flex items-start gap-2.5 text-xs text-[#A1A1AA] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  className="mt-0.5 accent-[#FF1E32]"
                />
                <span>
                  I agree to share this registration privately with authorized PRIME ESPORT moderators. Private account emails are never shown publicly.
                </span>
              </label>

              {regError && <p className="text-xs text-[#FF1E32]">{regError}</p>}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setRegTarget(null)}
                  className="px-4 py-2 text-sm text-[#A1A1AA] hover:text-white border border-white/15 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Submit Registration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <EnquiryModal
        open={esportsEnquiryOpen}
        onClose={() => setEsportsEnquiryOpen(false)}
        defaultCategory="esports"
        sourceForm="Esports Division Enquiry"
        sourcePath="/esports"
        heading="Esports Division Enquiry"
        subtitle="Reach our Esports Division for tournaments, competitive teams, collaborations, or hosting requests."
      />
    </div>
  );
}
