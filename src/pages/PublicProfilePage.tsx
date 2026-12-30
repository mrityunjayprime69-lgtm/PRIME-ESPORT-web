import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { ArrowLeft, ShieldCheck, Lock, User as UserIcon, Award, MessageSquare } from 'lucide-react';
import { db, formatTimestamp } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import { CommunityMember } from '../lib/types';
import { isSafeAvatarUrl } from '../lib/avatars';
import { formatPlatformRoleLabel, getPlatformRoleBadgeClass } from '../lib/permissions';
import { COMMUNITY_ACHIEVEMENTS } from '../lib/community';

interface PublicProfilePageProps {
  uid: string;
}

export function PublicProfilePage({ uid }: PublicProfilePageProps) {
  const { user, isOwner, navigate } = useApp();
  const [member, setMember] = useState<(CommunityMember & { profileVisibility?: string; showOnlineStatus?: boolean }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const snap = await getDoc(doc(db, 'communityMembers', uid));
        if (!active) return;
        if (!snap.exists()) {
          setMember(null);
        } else {
          setMember({
            ...(snap.data() as CommunityMember & { profileVisibility?: string; showOnlineStatus?: boolean }),
            uid: snap.id,
          });
        }
      } catch {
        if (active) setError('Unable to load public profile.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [uid]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center text-sm text-[#A1A1AA]">
        Loading profile...
      </div>
    );
  }

  if (error || !member) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center space-y-4">
        <UserIcon className="w-10 h-10 text-[#71717A] mx-auto" />
        <h1 className="text-2xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
          Profile Not Available
        </h1>
        <p className="text-sm text-[#A1A1AA]">
          {error || 'This user has not created a public community profile yet.'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/community')}
          className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-xs font-semibold chamfer-sm cursor-pointer"
        >
          Back to Community
        </button>
      </div>
    );
  }

  const isSelf = user?.uid === member.uid;
  const visibility = member.profileVisibility || 'public';
  const hiddenByPrivacy =
    !isSelf &&
    !isOwner &&
    (visibility === 'private' || (visibility === 'members' && !user));

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-12 space-y-6">
      <button
        type="button"
        onClick={() => window.history.back()}
        className="inline-flex items-center gap-1.5 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" /> Back
      </button>

      <div className="bg-[#111114] border border-white/10 p-6 sm:p-8 chamfer-card space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {isSafeAvatarUrl(member.photoURL) && !hiddenByPrivacy ? (
            <img
              src={member.photoURL}
              alt={member.displayName}
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-full object-cover border-2 border-[#FF1E32]/70 shrink-0 bg-[#050505]"
            />
          ) : (
            <div className="w-24 h-24 rounded-full bg-[#050505] border-2 border-white/15 flex items-center justify-center text-3xl font-bold text-[#FF1E32] shrink-0">
              {hiddenByPrivacy ? <Lock className="w-8 h-8 text-[#71717A]" /> : (member.displayName || 'M')[0].toUpperCase()}
            </div>
          )}

          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-3xl font-bold uppercase text-white truncate" style={{ fontFamily: 'var(--font-display)' }}>
                {hiddenByPrivacy && visibility === 'private' ? 'Private Member' : member.displayName}
              </h1>
              {member.verifiedMember && !hiddenByPrivacy && (
                <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2 py-0.5 text-xs border ${getPlatformRoleBadgeClass(member.role)}`}>
                {formatPlatformRoleLabel(member.role)}
              </span>
              <span className="px-2 py-0.5 text-[11px] bg-white/5 border border-white/10 text-[#A1A1AA] capitalize">
                {visibility} profile
              </span>
              {isSelf && (
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="text-xs text-[#FF1E32] hover:underline cursor-pointer ms-1"
                >
                  Customize Profile
                </button>
              )}
            </div>
          </div>
        </div>

        {hiddenByPrivacy ? (
          <div className="p-6 bg-[#050505] border border-white/10 text-center space-y-2">
            <Lock className="w-6 h-6 text-[#FF1E32] mx-auto" />
            <p className="text-sm font-medium text-white">
              {visibility === 'private'
                ? 'This profile is set to Private.'
                : 'Sign in to view this members-only profile.'}
            </p>
            <p className="text-xs text-[#A1A1AA]">
              Private account information and email addresses are always protected on PRIME ESPORT.
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-[#71717A]">About</h2>
              <p className="text-sm text-[#A1A1AA] whitespace-pre-wrap leading-relaxed">
                {member.bio || 'This member has not added a bio yet.'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-y border-white/10 py-4 text-xs">
              <div>
                <p className="text-[#71717A] flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5" /> Community Messages
                </p>
                <p className="mt-1 text-lg font-bold text-white tabular-nums">{member.messageCount || 0}</p>
              </div>
              <div>
                <p className="text-[#71717A] flex items-center gap-1">
                  <Award className="w-3.5 h-3.5" /> Badges Earned
                </p>
                <p className="mt-1 text-lg font-bold text-white tabular-nums">
                  {(member.achievements || []).length}
                </p>
              </div>
              <div>
                <p className="text-[#71717A]">Member Since</p>
                <p className="mt-1 text-sm text-white">{formatTimestamp(member.joinedAt)}</p>
              </div>
            </div>

            {(member.achievements || []).length > 0 && (
              <div className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-widest text-[#71717A]">
                  Badges &amp; Achievements
                </h2>
                <div className="flex flex-wrap gap-2">
                  {member.achievements.map((id) => {
                    const meta = COMMUNITY_ACHIEVEMENTS[id];
                    return (
                      <span
                        key={id}
                        title={meta?.description || id}
                        className="px-2.5 py-1 bg-[#050505] border border-white/15 text-xs text-white"
                      >
                        {meta?.label || id}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <p className="text-[11px] text-[#71717A]">
              Privacy notice: Private emails, login history, passwords, and tokens are never shown on public profiles.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
