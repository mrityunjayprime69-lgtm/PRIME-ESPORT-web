import { useEffect, useState, useCallback, FormEvent } from 'react';
import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  query,
  limit,
  orderBy,
  serverTimestamp,
  getDoc,
} from 'firebase/firestore';
import {
  Shield,
  Users,
  KeyRound,
  History,
  Search,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  ExternalLink,
  Ban,
  RotateCcw,
  User as UserIcon,
} from 'lucide-react';
import { db, formatTimestamp, OperationType, handleFirestoreError } from '../lib/firebase';
import { useApp } from '../context/AppContext';
import {
  UserProfile,
  AdminRoleRecord,
  CustomRoleRecord,
  RoleAuditLog,
  StaffRole,
} from '../lib/types';
import {
  ALL_PERMISSIONS,
  ASSIGNABLE_ROLES,
  DEFAULT_ROLE_PERMISSIONS,
  PermissionKey,
  PlatformRole,
  formatPlatformRoleLabel,
  getPlatformRoleBadgeClass,
} from '../lib/permissions';
import { ConfirmModal } from '../components/ConfirmModal';
import { isSafeAvatarUrl } from '../lib/avatars';

type RoleTab = 'users' | 'custom_roles' | 'audit';

const STAFF_ROLES: StaffRole[] = ['admin', 'moderator', 'editor', 'tournament_manager', 'team_manager'];
const PERM_GROUPS: Array<'Administration' | 'Community' | 'Tournaments' | 'Content'> = [
  'Administration',
  'Community',
  'Tournaments',
  'Content',
];

export function RoleManagementPage() {
  const { user, authReady, isOwner, navigate } = useApp();

  const [tab, setTab] = useState<RoleTab>('users');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [adminsMap, setAdminsMap] = useState<Map<string, AdminRoleRecord>>(new Map());
  const [customRoles, setCustomRoles] = useState<CustomRoleRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<RoleAuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [targetRole, setTargetRole] = useState<PlatformRole>('member');
  const [targetCustomRoleId, setTargetCustomRoleId] = useState('');
  const [targetPermissions, setTargetPermissions] = useState<PermissionKey[]>([]);
  const [suspendReason, setSuspendReason] = useState('');

  // Custom role form
  const [editingCustomRoleId, setEditingCustomRoleId] = useState<string | null>(null);
  const [crName, setCrName] = useState('');
  const [crDesc, setCrDesc] = useState('');
  const [crColor, setCrColor] = useState('#FF1E32');
  const [crPerms, setCrPerms] = useState<PermissionKey[]>([]);

  // Feedback & confirms
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [confirmRoleSave, setConfirmRoleSave] = useState(false);
  const [confirmSuspendTarget, setConfirmSuspendTarget] = useState<{ user: UserProfile; suspend: boolean } | null>(null);
  const [confirmDeleteCustomRole, setConfirmDeleteCustomRole] = useState<CustomRoleRecord | null>(null);

  const loadAll = useCallback(async () => {
    if (!user || !isOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [usersSnap, adminsSnap, customSnap, auditSnap] = await Promise.allSettled([
        getDocs(query(collection(db, 'users'), limit(200))),
        getDocs(query(collection(db, 'admins'), limit(200))),
        getDocs(query(collection(db, 'customRoles'), limit(100))),
        getDocs(query(collection(db, 'roleAuditLogs'), orderBy('createdAt', 'desc'), limit(100))),
      ]);

      if (usersSnap.status === 'fulfilled') {
        const list = usersSnap.value.docs.map((d) => ({
          uid: d.id,
          ...(d.data() as Omit<UserProfile, 'uid'>),
        }));
        list.sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
        setUsers(list);
      }
      if (adminsSnap.status === 'fulfilled') {
        const map = new Map<string, AdminRoleRecord>();
        adminsSnap.value.docs.forEach((d) => {
          map.set(d.id, d.data() as AdminRoleRecord);
        });
        setAdminsMap(map);
      }
      if (customSnap.status === 'fulfilled') {
        setCustomRoles(
          customSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomRoleRecord, 'id'>) }))
        );
      }
      if (auditSnap.status === 'fulfilled') {
        setAuditLogs(
          auditSnap.value.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoleAuditLog, 'id'>) }))
        );
      } else {
        try {
          const fallback = await getDocs(query(collection(db, 'roleAuditLogs'), limit(100)));
          setAuditLogs(
            fallback.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoleAuditLog, 'id'>) }))
          );
        } catch {
          setAuditLogs([]);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [user, isOwner]);

  useEffect(() => {
    if (authReady) {
      void loadAll();
    }
  }, [authReady, loadAll]);

  const selectUser = (u: UserProfile) => {
    setSelectedUser(u);
    setNotice(null);
    setError(null);
    const adminRec = adminsMap.get(u.uid);
    const effective = (adminRec?.role || u.role || 'member') as PlatformRole;
    setTargetRole(effective === 'user' as PlatformRole ? 'member' : effective);
    setTargetCustomRoleId(adminRec?.customRoleId || u.customRoleId || '');
    const initialPerms = Array.isArray(adminRec?.permissions)
      ? (adminRec!.permissions as PermissionKey[])
      : DEFAULT_ROLE_PERMISSIONS[effective] || [];
    setTargetPermissions(initialPerms);
    setSuspendReason(u.suspendedReason || '');
  };

  if (!authReady) {
    return (
      <div className="mx-auto max-w-[1440px] px-6 py-20 text-center text-sm text-[#A1A1AA]">
        Verifying Owner authority...
      </div>
    );
  }

  if (!user || !isOwner) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <div className="bg-[#111114] border border-[#FF1E32]/40 p-10 chamfer-card space-y-4">
          <Shield className="w-10 h-10 text-[#FF1E32] mx-auto" />
          <h1 className="text-3xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
            Owner Access Only
          </h1>
          <p className="text-sm text-[#A1A1AA]">
            Advanced Role &amp; Permission Management is strictly restricted to the verified PRIME ESPORT Owner account. Admins, Moderators, and regular members cannot access or alter role assignments.
          </p>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    );
  }

  const handleRoleDropdownChange = (newRole: PlatformRole) => {
    setTargetRole(newRole);
    setTargetPermissions(DEFAULT_ROLE_PERMISSIONS[newRole] ? [...DEFAULT_ROLE_PERMISSIONS[newRole]] : []);
  };

  const togglePermission = (perm: PermissionKey) => {
    setTargetPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const toggleCrPermission = (perm: PermissionKey) => {
    setCrPerms((prev) => (prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]));
  };

  const verifyWithServer = async (
    action: 'assign_role' | 'suspend_account' | 'restore_account',
    target: UserProfile,
    nextRole?: string,
    perms?: PermissionKey[]
  ) => {
    const idToken = await user.getIdToken();
    const currentRole = adminsMap.get(target.uid)?.role || target.role || 'member';
    const res = await fetch('/api/admin/roles/verify-action', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        action,
        targetUid: target.uid,
        targetEmail: target.email || undefined,
        targetCurrentRole: currentRole,
        nextRole,
        permissions: perms,
      }),
    });
    const payload = (await res.json()) as {
      ok?: boolean;
      approved?: boolean;
      error?: string;
      permissions?: string[];
      sanitizedPermissions?: string[];
    };
    if (!res.ok || (!payload.ok && !payload.approved)) {
      throw new Error(payload.error || 'Server denied this role management action.');
    }
    return payload;
  };

  const executeRoleSave = async () => {
    if (!selectedUser) return;
    setConfirmRoleSave(false);
    setBusy(true);
    setNotice(null);
    setError(null);

    let verificationPassed = false;
    try {
      if (selectedUser.role === 'owner' || selectedUser.uid === user.uid) {
        throw new Error('Owner accounts cannot be demoted, reassigned, or altered here.');
      }
      if (targetRole === 'owner') {
        throw new Error('Creating duplicate Owners through the UI is blocked by server policy.');
      }

      const verified = await verifyWithServer('assign_role', selectedUser, targetRole, targetPermissions);
      verificationPassed = true;
      const safePerms = (verified.sanitizedPermissions || verified.permissions || targetPermissions) as PermissionKey[];
      const prevRole = adminsMap.get(selectedUser.uid)?.role || selectedUser.role || 'member';

      // Write or delete /admins/{uid}
      const isElevatedStaff = STAFF_ROLES.includes(targetRole as StaffRole) || Boolean(targetCustomRoleId);
      const adminRef = doc(db, 'admins', selectedUser.uid);

      if (isElevatedStaff) {
        const existingAdmin = await getDoc(adminRef);
        const mappedStaffRole: StaffRole = STAFF_ROLES.includes(targetRole as StaffRole)
          ? (targetRole as StaffRole)
          : 'moderator';
        if (existingAdmin.exists()) {
          await updateDoc(adminRef, {
            role: mappedStaffRole,
            customRoleId: targetCustomRoleId || '',
            permissions: safePerms,
            assignedBy: user.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(adminRef, {
            uid: selectedUser.uid,
            email: selectedUser.email,
            role: mappedStaffRole,
            customRoleId: targetCustomRoleId || '',
            permissions: safePerms,
            assignedBy: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const existingAdmin = await getDoc(adminRef);
        if (existingAdmin.exists()) {
          await deleteDoc(adminRef);
        }
      }

      // Update /users/{uid}
      await updateDoc(doc(db, 'users', selectedUser.uid), {
        role: targetRole,
        customRoleId: targetCustomRoleId || '',
        updatedAt: serverTimestamp(),
      });

      // Mirror safe role/verifiedMember badge in /communityMembers/{uid} if exists
      try {
        const cmRef = doc(db, 'communityMembers', selectedUser.uid);
        const cmSnap = await getDoc(cmRef);
        if (cmSnap.exists()) {
          await updateDoc(cmRef, {
            role: targetRole,
            verifiedMember: targetRole === 'verified_member' || isElevatedStaff,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // best-effort sync
      }

      // Immutable role audit log
      await addDoc(collection(db, 'roleAuditLogs'), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        targetUid: selectedUser.uid,
        targetEmail: selectedUser.email,
        action: 'role_updated',
        previousRole: prevRole,
        nextRole: targetRole,
        permissionsChanged: safePerms,
        summary: `Changed ${selectedUser.displayName || selectedUser.email} from ${prevRole} to ${targetRole}${targetCustomRoleId ? ` (custom role: ${targetCustomRoleId})` : ''} with ${safePerms.length} permission(s).`,
        createdAt: serverTimestamp(),
      });

      setNotice(`Role and permissions updated for ${selectedUser.displayName || selectedUser.email}.`);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save role assignment.';
      setError(msg);
      if (verificationPassed) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `users/${selectedUser.uid}`);
        } catch {
          // already logged
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const executeSuspendToggle = async () => {
    if (!confirmSuspendTarget) return;
    const { user: target, suspend } = confirmSuspendTarget;
    setConfirmSuspendTarget(null);
    setBusy(true);
    setNotice(null);
    setError(null);

    try {
      if (target.role === 'owner' || target.uid === user.uid) {
        throw new Error('Owner accounts cannot be suspended.');
      }

      await verifyWithServer(suspend ? 'suspend_account' : 'restore_account', target);

      await updateDoc(doc(db, 'users', target.uid), {
        suspended: suspend,
        suspendedReason: suspend ? suspendReason.trim().slice(0, 400) : '',
        updatedAt: serverTimestamp(),
      });

      await addDoc(collection(db, 'roleAuditLogs'), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        targetUid: target.uid,
        targetEmail: target.email,
        action: suspend ? 'account_suspended' : 'account_restored',
        summary: suspend
          ? `Suspended ${target.displayName || target.email}. Reason: ${suspendReason.trim() || 'Policy violation'}`
          : `Restored account access for ${target.displayName || target.email}.`,
        createdAt: serverTimestamp(),
      });

      setNotice(
        suspend
          ? `${target.displayName || target.email} has been suspended.`
          : `${target.displayName || target.email} has been restored.`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update suspension status.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCustomRole = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const cleanName = crName.trim().slice(0, 60);
      if (cleanName.length < 2) {
        throw new Error('Custom role name must be at least 2 characters.');
      }
      const roleId = editingCustomRoleId || `cr_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 40)}_${Date.now().toString(36).slice(-4)}`;
      const ref = doc(db, 'customRoles', roleId);
      const existing = await getDoc(ref);

      if (existing.exists()) {
        await updateDoc(ref, {
          name: cleanName,
          description: crDesc.trim().slice(0, 300),
          badgeColor: crColor,
          permissions: crPerms,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          name: cleanName,
          description: crDesc.trim().slice(0, 300),
          badgeColor: crColor,
          permissions: crPerms,
          createdBy: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await addDoc(collection(db, 'roleAuditLogs'), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: existing.exists() ? 'custom_role_updated' : 'custom_role_created',
        permissionsChanged: crPerms,
        summary: `${existing.exists() ? 'Updated' : 'Created'} custom role "${cleanName}" with ${crPerms.length} permission(s).`,
        createdAt: serverTimestamp(),
      });

      setCrName('');
      setCrDesc('');
      setCrPerms([]);
      setEditingCustomRoleId(null);
      setNotice(`Custom role "${cleanName}" saved.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save custom role.');
    } finally {
      setBusy(false);
    }
  };

  const executeDeleteCustomRole = async () => {
    if (!confirmDeleteCustomRole) return;
    const role = confirmDeleteCustomRole;
    setConfirmDeleteCustomRole(null);
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      await deleteDoc(doc(db, 'customRoles', role.id));
      await addDoc(collection(db, 'roleAuditLogs'), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: 'custom_role_deleted',
        summary: `Deleted custom role "${role.name}".`,
        createdAt: serverTimestamp(),
      });
      setNotice(`Custom role "${role.name}" deleted.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete custom role.');
    } finally {
      setBusy(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (u.displayName || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.role || '').toLowerCase().includes(q)
    );
  });

  const selectedIsProtectedOwner =
    selectedUser && (selectedUser.role === 'owner' || selectedUser.uid === user.uid);

  return (
    <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-10">
      <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#FF1E32] mb-1">
            Owner Security Console
          </p>
          <h1 className="text-3xl font-bold uppercase text-white" style={{ fontFamily: 'var(--font-display)' }}>
            Role &amp; Permission Management
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-1 max-w-2xl">
            Assign platform roles, customize granular permissions, manage custom roles, suspend or restore accounts, and inspect immutable audit logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="px-4 py-2 bg-[#111114] border border-white/15 hover:border-[#FF1E32] text-white text-xs font-semibold cursor-pointer"
          >
            Admin Workspace
          </button>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-4 py-2 bg-[#111114] border border-white/15 hover:border-white/40 text-white text-xs font-semibold cursor-pointer"
          >
            My Dashboard
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-2">
        {(
          [
            { id: 'users', label: `Users & Roles (${users.length})`, icon: Users },
            { id: 'custom_roles', label: `Custom Roles (${customRoles.length})`, icon: KeyRound },
            { id: 'audit', label: `Role Audit History (${auditLogs.length})`, icon: History },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold cursor-pointer chamfer-sm ${
                tab === item.id
                  ? 'bg-[#FF1E32] text-white'
                  : 'bg-[#111114] border border-white/10 text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="mb-6 bg-emerald-500/10 border border-emerald-500/40 px-4 py-3 text-sm text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
        </div>
      )}
      {error && (
        <div className="mb-6 bg-[#FF1E32]/10 border border-[#FF1E32]/40 px-4 py-3 text-sm text-[#FF1E32] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-sm text-[#A1A1AA]">Loading users and roles...</div>
      ) : tab === 'users' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: searchable user list */}
          <div className="lg:col-span-5 bg-[#111114] border border-white/10 p-5 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#71717A] absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by display name or email..."
                className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] ps-9 pe-3 py-2 text-sm text-white outline-none"
              />
            </div>

            <div className="max-h-[580px] overflow-y-auto divide-y divide-white/10">
              {filteredUsers.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#A1A1AA]">No users match your search.</p>
              ) : (
                filteredUsers.map((u) => {
                  const rec = adminsMap.get(u.uid);
                  const roleLabel = rec?.role || u.role || 'member';
                  const active = selectedUser?.uid === u.uid;
                  const av = isSafeAvatarUrl(u.photoURL) ? u.photoURL : '';
                  return (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => selectUser(u)}
                      className={`w-full py-3 px-2 flex items-center justify-between gap-3 text-start cursor-pointer transition-colors ${
                        active ? 'bg-[#FF1E32]/15' : 'hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {av ? (
                          <img
                            src={av}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-[#050505] border border-white/15 flex items-center justify-center shrink-0">
                            <UserIcon className="w-4 h-4 text-[#71717A]" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">
                            {u.displayName || 'Unnamed User'}
                            {u.suspended && (
                              <span className="ms-2 text-[10px] text-[#FF1E32] uppercase font-mono">
                                [Suspended]
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-[#A1A1AA] truncate">{u.email}</p>
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 text-[10px] border shrink-0 ${getPlatformRoleBadgeClass(roleLabel)}`}>
                        {formatPlatformRoleLabel(roleLabel)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: selected user editor */}
          <div className="lg:col-span-7">
            {!selectedUser ? (
              <div className="bg-[#111114] border border-white/10 p-12 text-center">
                <Users className="w-8 h-8 text-[#FF1E32] mx-auto mb-3" />
                <p className="text-sm text-[#A1A1AA]">
                  Select a user from the list to inspect their profile, assign a role, configure granular permissions, or suspend/restore access.
                </p>
              </div>
            ) : (
              <div className="bg-[#111114] border border-white/10 p-6 sm:p-7 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                  <div className="flex items-center gap-4">
                    {isSafeAvatarUrl(selectedUser.photoURL) ? (
                      <img
                        src={selectedUser.photoURL}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-full object-cover border border-white/20"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-[#050505] border border-white/20 flex items-center justify-center">
                        <UserIcon className="w-6 h-6 text-[#71717A]" />
                      </div>
                    )}
                    <div>
                      <h2 className="text-xl font-semibold text-white">{selectedUser.displayName || 'Member'}</h2>
                      <p className="text-xs text-[#A1A1AA]">{selectedUser.email}</p>
                      <p className="text-[11px] font-mono text-[#71717A] mt-0.5">UID: {selectedUser.uid}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/profile/${selectedUser.uid}`)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF1E32] hover:underline cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Public Profile
                  </button>
                </div>

                {selectedIsProtectedOwner ? (
                  <div className="bg-[#FF1E32]/10 border border-[#FF1E32]/40 p-4 text-sm text-[#FF1E32]">
                    Protected Owner account. Owner privileges cannot be removed, demoted, or suspended from this panel.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs text-[#A1A1AA] mb-1.5">Platform Role</label>
                        <select
                          value={targetRole}
                          onChange={(e) => handleRoleDropdownChange(e.target.value as PlatformRole)}
                          className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2.5 text-sm text-white outline-none"
                        >
                          {ASSIGNABLE_ROLES.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-[#71717A] mt-1">
                          {ASSIGNABLE_ROLES.find((r) => r.value === targetRole)?.description}
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs text-[#A1A1AA] mb-1.5">Custom Role (Optional)</label>
                        <select
                          value={targetCustomRoleId}
                          onChange={(e) => setTargetCustomRoleId(e.target.value)}
                          className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3 py-2.5 text-sm text-white outline-none"
                        >
                          <option value="">None</option>
                          {customRoles.map((cr) => (
                            <option key={cr.id} value={cr.id}>
                              {cr.name}
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-[#71717A] mt-1">
                          Adds all permissions configured in that custom role.
                        </p>
                      </div>
                    </div>

                    {/* Granular permission overrides */}
                    <div className="space-y-4 pt-2">
                      <p className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
                        Granular Permissions ({targetPermissions.length} selected)
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {PERM_GROUPS.map((group) => (
                          <div key={group} className="bg-[#050505] border border-white/10 p-3.5 space-y-2.5">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#FF1E32]">
                              {group}
                            </p>
                            {ALL_PERMISSIONS.filter((p) => p.group === group).map((perm) => (
                              <label key={perm.key} className="flex items-start gap-2.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={targetPermissions.includes(perm.key)}
                                  onChange={() => togglePermission(perm.key)}
                                  className="mt-0.5 accent-[#FF1E32]"
                                />
                                <div>
                                  <p className="text-xs font-medium text-white">{perm.label}</p>
                                  <p className="text-[10px] text-[#71717A]">{perm.description}</p>
                                </div>
                              </label>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmRoleSave(true)}
                        className="px-6 py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
                      >
                        {busy ? 'Saving...' : 'Save Role & Permissions'}
                      </button>
                    </div>

                    {/* Account suspension block */}
                    <div className="pt-6 border-t border-white/10 space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-widest text-[#A1A1AA]">
                        Account Status &amp; Suspension
                      </p>
                      <input
                        value={suspendReason}
                        onChange={(e) => setSuspendReason(e.target.value)}
                        maxLength={400}
                        placeholder="Reason for suspension (recorded in audit log)..."
                        className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2 text-sm text-white outline-none"
                      />
                      <div className="flex flex-wrap gap-3">
                        {selectedUser.suspended ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmSuspendTarget({ user: selectedUser, suspend: false })}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Restore Account
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmSuspendTarget({ user: selectedUser, suspend: true })}
                            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#FF1E32]/15 border border-[#FF1E32]/50 hover:bg-[#FF1E32] text-[#FF1E32] hover:text-white text-xs font-semibold cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" /> Suspend Account
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'custom_roles' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form onSubmit={handleSaveCustomRole} className="lg:col-span-5 bg-[#111114] border border-white/10 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#FF1E32]" />
              {editingCustomRoleId ? 'Edit Custom Role' : 'Create Custom Role'}
            </h2>
            <input
              required
              minLength={2}
              maxLength={60}
              placeholder="Role Name (e.g., Event Coordinator)"
              value={crName}
              onChange={(e) => setCrName(e.target.value)}
              className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2 text-sm text-white outline-none"
            />
            <textarea
              rows={2}
              maxLength={300}
              placeholder="Role description..."
              value={crDesc}
              onChange={(e) => setCrDesc(e.target.value)}
              className="w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2 text-sm text-white outline-none"
            />
            <div className="flex items-center gap-3 text-xs text-[#A1A1AA]">
              <label>Badge Accent:</label>
              <input
                type="color"
                value={crColor}
                onChange={(e) => setCrColor(e.target.value)}
                className="w-8 h-8 bg-transparent border border-white/15 cursor-pointer"
              />
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto bg-[#050505] border border-white/10 p-3">
              {ALL_PERMISSIONS.map((perm) => (
                <label key={perm.key} className="flex items-center gap-2 text-xs text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={crPerms.includes(perm.key)}
                    onChange={() => toggleCrPermission(perm.key)}
                    className="accent-[#FF1E32]"
                  />
                  <span>{perm.label}</span>
                </label>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-50"
              >
                {editingCustomRoleId ? 'Update Role' : 'Create Role'}
              </button>
              {editingCustomRoleId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCustomRoleId(null);
                    setCrName('');
                    setCrDesc('');
                    setCrPerms([]);
                  }}
                  className="px-4 py-2 border border-white/15 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {customRoles.length === 0 ? (
              <div className="bg-[#111114] border border-white/10 p-12 text-center text-sm text-[#A1A1AA]">
                No custom roles created yet.
              </div>
            ) : (
              customRoles.map((cr) => (
                <div key={cr.id} className="bg-[#111114] border border-white/10 p-5 flex items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ backgroundColor: cr.badgeColor || '#FF1E32' }}
                      />
                      <h3 className="text-base font-semibold text-white">{cr.name}</h3>
                    </div>
                    {cr.description && <p className="text-xs text-[#A1A1AA]">{cr.description}</p>}
                    <p className="text-[11px] font-mono text-[#71717A]">
                      {(cr.permissions || []).length} permission(s): {(cr.permissions || []).join(', ') || 'none'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCustomRoleId(cr.id);
                        setCrName(cr.name);
                        setCrDesc(cr.description || '');
                        setCrColor(cr.badgeColor || '#FF1E32');
                        setCrPerms((cr.permissions || []) as PermissionKey[]);
                      }}
                      className="px-3 py-1.5 border border-white/15 text-xs text-white hover:border-[#FF1E32] cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCustomRole(cr)}
                      className="p-1.5 text-[#FF1E32] hover:bg-[#FF1E32]/10 cursor-pointer"
                      aria-label={`Delete ${cr.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="bg-[#111114] border border-white/10 p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Immutable Role &amp; Security Audit History</h2>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-[#A1A1AA]">No role management changes logged yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead className="text-[#A1A1AA] border-b border-white/10">
                  <tr>
                    <th className="py-2.5 pe-4 text-start font-medium">Action</th>
                    <th className="py-2.5 pe-4 text-start font-medium">Summary</th>
                    <th className="py-2.5 pe-4 text-start font-medium">Actor</th>
                    <th className="py-2.5 text-end font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 pe-4 font-mono text-[#FF1E32] whitespace-nowrap">{log.action}</td>
                      <td className="py-3 pe-4 text-white">{log.summary}</td>
                      <td className="py-3 pe-4 text-[#A1A1AA]">{log.actorEmail}</td>
                      <td className="py-3 text-end text-[#A1A1AA] tabular-nums whitespace-nowrap">
                        {formatTimestamp(log.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmRoleSave}
        title="Confirm Role & Permission Update"
        description={`Apply role "${formatPlatformRoleLabel(targetRole)}" with ${targetPermissions.length} permission(s) to ${selectedUser?.displayName || selectedUser?.email || 'this user'}? This action is verified server-side and recorded permanently in the audit log.`}
        confirmLabel="Apply Changes"
        onConfirm={() => void executeRoleSave()}
        onCancel={() => setConfirmRoleSave(false)}
      />

      <ConfirmModal
        open={Boolean(confirmSuspendTarget)}
        title={confirmSuspendTarget?.suspend ? 'Suspend Account' : 'Restore Account'}
        description={
          confirmSuspendTarget?.suspend
            ? `Suspend "${confirmSuspendTarget.user.displayName || confirmSuspendTarget.user.email}"? They will lose tournament creation and posting privileges until restored.`
            : `Restore full platform access for "${confirmSuspendTarget?.user.displayName || confirmSuspendTarget?.user.email}"?`
        }
        confirmLabel={confirmSuspendTarget?.suspend ? 'Suspend' : 'Restore'}
        destructive={Boolean(confirmSuspendTarget?.suspend)}
        onConfirm={() => void executeSuspendToggle()}
        onCancel={() => setConfirmSuspendTarget(null)}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteCustomRole)}
        title="Delete Custom Role"
        description={`Delete custom role "${confirmDeleteCustomRole?.name || ''}"? Users assigned this role ID should be updated separately.`}
        confirmLabel="Delete Role"
        destructive
        onConfirm={() => void executeDeleteCustomRole()}
        onCancel={() => setConfirmDeleteCustomRole(null)}
      />
    </div>
  );
}
