import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { User } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  db,
  subscribeToAuth,
  signInWithGoogle,
  resolveGoogleRedirectResult,
  connectGmailWorkspace,
  clearGmailAccessToken,
  establishServerSessionCookie,
  formatAuthError,
  GoogleSignInMode,
  logoutUser,
  getGmailAccessToken,
  OperationType,
  handleFirestoreError,
} from '../lib/firebase';
import {
  UserProfile,
  SiteSettings,
  StaffRole,
  SystemConfigStatus,
  AdminRoleRecord,
  CustomRoleRecord,
} from '../lib/types';
import { PermissionKey, resolveEffectivePermissions } from '../lib/permissions';
import {
  LangCode,
  SUPPORTED_LANGUAGES,
  getLangMeta,
  translateKey,
} from '../lib/i18n';
import { COMPANY } from '../lib/constants';

interface AppContextValue {
  route: string;
  navigate: (path: string) => void;
  user: User | null;
  profile: UserProfile | null;
  staffRole: StaffRole | null;
  authReady: boolean;
  authError: string | null;
  clearAuthError: () => void;
  gmailToken: string | null;
  isOwner: boolean;
  isAdmin: boolean;
  isEditor: boolean;
  isModerator: boolean;
  isTournamentManager: boolean;
  isStaff: boolean;
  permissions: Set<PermissionKey>;
  hasPermission: (key: PermissionKey) => boolean;
  signInGoogle: (mode?: GoogleSignInMode) => Promise<{ redirected: boolean }>;
  connectGmail: () => Promise<void>;
  disconnectGmail: () => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  lang: LangCode;
  setLang: (code: LangCode) => void;
  dir: 'ltr' | 'rtl';
  t: (key: string) => string;
  siteSettings: SiteSettings;
  refreshSiteSettings: () => Promise<void>;
  configStatus: SystemConfigStatus | null;
}

const AppContext = createContext<AppContextValue | null>(null);

const LANG_STORAGE_KEY = 'prime_esport_lang';

function getInitialLang(): LangCode {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
      return saved as LangCode;
    }
  } catch {
    // ignore storage access issues
  }
  return 'en';
}

function normalizeRoute(pathname: string): string {
  const cleanPath = (pathname || '/').split('?')[0].split('#')[0];
  if (!cleanPath || cleanPath === '/') return '/';
  const trimmed = cleanPath.replace(/\/+$/, '');
  return trimmed || '/';
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<string>(() => normalizeRoute(window.location.pathname));
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [staffRole, setStaffRole] = useState<StaffRole | null>(null);
  const [permissions, setPermissions] = useState<Set<PermissionKey>>(() => new Set());
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [lang, setLangState] = useState<LangCode>(getInitialLang);
  const [translationOverrides, setTranslationOverrides] = useState<Record<string, string>>({});
  const [siteSettings, setSiteSettings] = useState<SiteSettings>({});
  const [configStatus, setConfigStatus] = useState<SystemConfigStatus | null>(null);
  const syncInFlightRef = useRef<Map<string, Promise<void>>>(new Map());
  const loginHistoryRecordedRef = useRef<Set<string>>(new Set());

  const navigate = useCallback((path: string) => {
    const raw = path || '/';
    const hashIdx = raw.indexOf('#');
    const hash = hashIdx >= 0 ? raw.slice(hashIdx) : '';
    const withoutHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
    const queryIdx = withoutHash.indexOf('?');
    const search = queryIdx >= 0 ? withoutHash.slice(queryIdx) : '';
    const cleanPath = normalizeRoute(withoutHash);
    const fullUrl = `${cleanPath}${search}${hash}`;
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (currentUrl !== fullUrl) {
      window.history.pushState({}, '', fullUrl);
    }
    setRoute(cleanPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(normalizeRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Sync HTML dir/lang attribute for Arabic RTL support
  const meta = getLangMeta(lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = meta.dir;
  }, [lang, meta.dir]);

  const setLang = useCallback((code: LangCode) => {
    setLangState(code);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, code);
    } catch {
      // harmless preference
    }
  }, []);

  // Load admin translation overrides for selected language
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'translations', lang));
        if (active && snap.exists()) {
          const data = snap.data() as { strings?: Record<string, string> };
          setTranslationOverrides(data.strings || {});
        } else if (active) {
          setTranslationOverrides({});
        }
      } catch {
        if (active) setTranslationOverrides({});
      }
    })();
    return () => {
      active = false;
    };
  }, [lang]);

  const t = useCallback(
    (key: string) => translateKey(lang, key, translationOverrides),
    [lang, translationOverrides]
  );

  // Load public CMS site settings
  const refreshSiteSettings = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'siteSettings', 'public'));
      if (snap.exists()) {
        setSiteSettings(snap.data() as SiteSettings);
      }
    } catch {
      // Use defaults if public settings document has not been configured yet
    }
  }, []);

  useEffect(() => {
    void refreshSiteSettings();
    fetch('/api/system/config-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: SystemConfigStatus | null) => {
        if (d) setConfigStatus(d);
      })
      .catch(() => {});
  }, [refreshSiteSettings]);

  const syncUserProfile = useCallback(async (firebaseUser: User): Promise<void> => {
    const existing = syncInFlightRef.current.get(firebaseUser.uid);
    if (existing) {
      return existing;
    }

    const task = (async () => {
      const userRef = doc(db, 'users', firebaseUser.uid);
      const adminRef = doc(db, 'admins', firebaseUser.uid);

      let resolvedRole: StaffRole | null = null;
      let assignedPerms: PermissionKey[] = [];
      let customRolePerms: PermissionKey[] = [];
      try {
        const adminSnap = await getDoc(adminRef);
        if (adminSnap.exists()) {
          const adminData = adminSnap.data() as AdminRoleRecord;
          resolvedRole = adminData.role || null;
          if (Array.isArray(adminData.permissions)) {
            assignedPerms = adminData.permissions as PermissionKey[];
          }
          if (adminData.customRoleId) {
            try {
              const crSnap = await getDoc(doc(db, 'customRoles', adminData.customRoleId));
              if (crSnap.exists()) {
                const crData = crSnap.data() as CustomRoleRecord;
                if (Array.isArray(crData.permissions)) {
                  customRolePerms = crData.permissions as PermissionKey[];
                }
              }
            } catch {
              // ignore missing custom role
            }
          }
        }
      } catch {
        resolvedRole = null;
      }

      // Server-side owner verification using cryptographic Firebase ID token
      const emailLower = (firebaseUser.email || '').trim().toLowerCase();
      let isVerifiedOwner = false;
      try {
        const idToken = await firebaseUser.getIdToken();
        const verifyRes = await fetch('/api/auth/verify-owner', {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (verifyRes.ok) {
          const verifyData = (await verifyRes.json()) as { isOwner?: boolean };
          isVerifiedOwner = Boolean(verifyData.isOwner);
        } else {
          isVerifiedOwner = false;
        }
      } catch {
        isVerifiedOwner =
          firebaseUser.emailVerified && COMPANY.bootstrapOwnerEmails.includes(emailLower);
      }

      if (isVerifiedOwner) {
        resolvedRole = 'owner';
      }

      setStaffRole(resolvedRole);
      setPermissions(resolveEffectivePermissions(resolvedRole, assignedPerms, customRolePerms));

      // Establish HttpOnly signed session cookie (non-blocking)
      void establishServerSessionCookie(firebaseUser);

      // Record one login history entry per browser session
      const sessionKey = `prime_login_logged_${firebaseUser.uid}`;
      let alreadyLogged = loginHistoryRecordedRef.current.has(firebaseUser.uid);
      try {
        if (window.sessionStorage.getItem(sessionKey) === '1') alreadyLogged = true;
      } catch {
        // ignore storage errors
      }
      if (!alreadyLogged) {
        loginHistoryRecordedRef.current.add(firebaseUser.uid);
        try {
          window.sessionStorage.setItem(sessionKey, '1');
        } catch {
          // ignore
        }
        const providerId = firebaseUser.providerData?.[0]?.providerId || 'password';
        const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser';
        const deviceSummary = ua.replace(/[()]/g, '').slice(0, 140) || 'Web browser';
        void addDoc(collection(db, 'users', firebaseUser.uid, 'loginHistory'), {
          provider: providerId.slice(0, 40),
          deviceSummary,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }

      let snap;
      try {
        snap = await getDoc(userRef);
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : '';
        if (code === 'unavailable' || msg.includes('the client is offline')) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          try {
            snap = await getDoc(userRef);
          } catch (retryErr) {
            try {
              handleFirestoreError(retryErr, OperationType.GET, `users/${firebaseUser.uid}`);
            } catch {
              // Error already logged with structured context
            }
            return;
          }
        } else {
          try {
            handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
          } catch {
            // Error already logged with structured context
          }
          return;
        }
      }

      if (snap.exists()) {
        const existingProfile = snap.data() as UserProfile;
        // Upgrade existing database record in place if server verified this account as Owner
        // (preserves existing displayName, bio, registrations, notifications, and support tickets)
        if (isVerifiedOwner && existingProfile.role !== 'owner') {
          try {
            await updateDoc(userRef, {
              role: 'owner',
              updatedAt: serverTimestamp(),
            });
            const upgraded = await getDoc(userRef);
            if (upgraded.exists()) {
              setProfile(upgraded.data() as UserProfile);
              return;
            }
          } catch (err) {
            try {
              handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
            } catch {
              // Error already logged; fall back to existing profile display
            }
          }
        }
        setProfile(existingProfile);
        return;
      }

      const safeDisplayName = (
        (firebaseUser.displayName || '').trim() ||
        emailLower.split('@')[0] ||
        'Member'
      ).slice(0, 80);

      const rawPhoto = (firebaseUser.photoURL || '').trim();
      const safePhotoURL =
        rawPhoto.length <= 500 &&
        (rawPhoto === '' || rawPhoto.startsWith('https://') || rawPhoto.startsWith('http://'))
          ? rawPhoto
          : '';

      const safeEmail = (firebaseUser.email || '').trim().slice(0, 200);
      const newProfile = {
        uid: firebaseUser.uid,
        email: safeEmail,
        displayName: safeDisplayName,
        photoURL: safePhotoURL,
        role: isVerifiedOwner ? 'owner' : 'user',
        locale: getInitialLang(),
        twoFactorEnabled: false,
        deletionRequested: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(userRef, newProfile);
        const created = await getDoc(userRef);
        if (created.exists()) {
          setProfile(created.data() as UserProfile);
        }
      } catch (err) {
        // Recover cleanly if another tab created the profile at the same instant
        try {
          const retrySnap = await getDoc(userRef);
          if (retrySnap.exists()) {
            setProfile(retrySnap.data() as UserProfile);
            return;
          }
        } catch {
          // Fall through to report original create error
        }
        try {
          handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}`);
        } catch {
          // Error already logged with structured context
        }
      }
    })();

    syncInFlightRef.current.set(firebaseUser.uid, task);
    try {
      await task;
    } finally {
      if (syncInFlightRef.current.get(firebaseUser.uid) === task) {
        syncInFlightRef.current.delete(firebaseUser.uid);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    let redirectDone = false;
    let authEventSeen = false;

    const finalizeReady = () => {
      if (active && redirectDone && authEventSeen) {
        setAuthReady(true);
      }
    };

    // Complete mobile / fallback Google OAuth redirect sign-in if returning from Google
    void resolveGoogleRedirectResult()
      .then(async (redirectUser) => {
        if (!active) return;
        if (redirectUser) {
          setAuthError(null);
          setUser(redirectUser);
          await syncUserProfile(redirectUser);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setAuthError(formatAuthError(err));
      })
      .finally(() => {
        redirectDone = true;
        finalizeReady();
      });

    const unsub = subscribeToAuth(async (firebaseUser, token) => {
      if (!active) return;
      setUser(firebaseUser);
      setGmailToken(token || getGmailAccessToken());
      if (firebaseUser) {
        setAuthError(null);
        await syncUserProfile(firebaseUser);
      } else {
        setProfile(null);
        setStaffRole(null);
      }
      authEventSeen = true;
      finalizeReady();
    });

    return () => {
      active = false;
      unsub();
    };
  }, [syncUserProfile]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signInGoogle = useCallback(
    async (mode: GoogleSignInMode = 'auto'): Promise<{ redirected: boolean }> => {
      setAuthError(null);
      try {
        const res = await signInWithGoogle(mode);
        if (res.redirected) {
          return { redirected: true };
        }
        if (res.user) {
          setUser(res.user);
          await syncUserProfile(res.user);
        }
        return { redirected: false };
      } catch (err: unknown) {
        const formatted = formatAuthError(err);
        setAuthError(formatted);
        throw new Error(formatted);
      }
    },
    [syncUserProfile]
  );

  const connectGmail = useCallback(async () => {
    try {
      const token = await connectGmailWorkspace();
      setGmailToken(token);
    } catch (err: unknown) {
      throw new Error(formatAuthError(err));
    }
  }, []);

  const disconnectGmail = useCallback(() => {
    clearGmailAccessToken();
    setGmailToken(null);
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (user) {
        window.sessionStorage.removeItem(`prime_login_logged_${user.uid}`);
        loginHistoryRecordedRef.current.delete(user.uid);
      }
    } catch {
      // ignore
    }
    await logoutUser();
    setUser(null);
    setProfile(null);
    setStaffRole(null);
    setPermissions(new Set());
    setGmailToken(null);
    setAuthError(null);
    if (
      route === '/dashboard' ||
      route === '/admin' ||
      route.startsWith('/admin/') ||
      route === '/control-panel'
    ) {
      navigate('/');
    }
  }, [navigate, route, user]);

  const refreshProfile = useCallback(async () => {
    if (user) await syncUserProfile(user);
  }, [user, syncUserProfile]);

  const hasPermission = useCallback(
    (key: PermissionKey): boolean => {
      if (staffRole === 'owner') return true;
      return permissions.has(key);
    },
    [staffRole, permissions]
  );

  const isOwner = staffRole === 'owner';
  const isAdmin = isOwner || staffRole === 'admin';
  const isEditor = isAdmin || staffRole === 'editor' || permissions.has('manage_content');
  const isModerator = isAdmin || staffRole === 'moderator' || permissions.has('moderate_messages');
  const isTournamentManager =
    isAdmin || staffRole === 'tournament_manager' || permissions.has('manage_tournaments');
  const isStaff = Boolean(staffRole);

  return (
    <AppContext.Provider
      value={{
        route,
        navigate,
        user,
        profile,
        staffRole,
        authReady,
        authError,
        clearAuthError,
        gmailToken,
        isOwner,
        isAdmin,
        isEditor,
        isModerator,
        isTournamentManager,
        isStaff,
        permissions,
        hasPermission,
        signInGoogle,
        connectGmail,
        disconnectGmail,
        signOut,
        refreshProfile,
        lang,
        setLang,
        dir: meta.dir,
        t,
        siteSettings,
        refreshSiteSettings,
        configStatus,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
