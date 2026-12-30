import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  EmailAuthProvider,
  browserLocalPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  updatePassword,
  getRedirectResult,
  reauthenticateWithPopup,
  reauthenticateWithCredential,
  signOut,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  doc,
  getDocFromServer,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const config = firebaseConfig as typeof firebaseConfig & {
  firestoreDatabaseId?: string;
};

// Initialize single Firebase app instance
const app = initializeApp(config);

// Explicit database ID matching the verified live Enterprise Firestore database
// (the "(default)" database does not exist in project basic-cocoa-w4cnq).
const FIRESTORE_DATABASE_ID =
  config.firestoreDatabaseId || 'ai-studio-ad8fc08f-51e4-4611-bc86-d55772828a4d';

function createFirestoreClient() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      FIRESTORE_DATABASE_ID
    );
  } catch {
    return getFirestore(app, FIRESTORE_DATABASE_ID);
  }
}

export const db = createFirestoreClient();

export const auth = getAuth(app);

// Explicitly persist Firebase Auth sessions across reloads on desktop & mobile browsers
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Some privacy-restricted browser contexts fall back to session/memory persistence automatically.
});

// Public Google Sign-In provider:
// STRICTLY uses default non-sensitive identity scopes (openid, email, profile).
// NEVER attach Gmail/Workspace scopes here, or Google will block public users with 403 access_denied.
const publicGoogleProvider = new GoogleAuthProvider();
publicGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// Incremental Gmail Workspace provider:
// Invoked ONLY when an authenticated staff/admin explicitly clicks "Connect Gmail".
function createGmailProvider(loginHint?: string | null): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/gmail.readonly');
  provider.addScope('https://www.googleapis.com/auth/gmail.send');
  provider.setCustomParameters(
    loginHint
      ? { prompt: 'consent select_account', login_hint: loginHint }
      : { prompt: 'consent select_account' }
  );
  return provider;
}

// Strict in-memory cache for Google Workspace OAuth access token (never persisted to localStorage)
let cachedGmailAccessToken: string | null = null;

export const getGmailAccessToken = (): string | null => cachedGmailAccessToken;

export const clearGmailAccessToken = (): void => {
  cachedGmailAccessToken = null;
};

export type GoogleSignInMode = 'auto' | 'popup' | 'redirect';

export function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function isMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
}

export function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || '');
  const lower = rawMessage.toLowerCase();

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Google Sign-In pop-up was closed before completing sign-in. Please try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in request replaced this pop-up. Please try again.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by your browser. Allow pop-ups or use Redirect Sign-In (Mobile / Android).';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Domain "${host}" is not authorized in Firebase Authentication. Add it under Firebase Console > Authentication > Settings > Authorized domains.`;
    }
    case 'auth/operation-not-allowed':
      return 'Google Sign-In provider is disabled in Firebase Console. Enable it under Authentication > Sign-in method.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'This browser environment does not support pop-up sign-in. Open the site directly in Chrome/Safari and use Redirect Sign-In.';
    case 'auth/network-request-failed':
      return 'Network error during Google Sign-In. Check your internet connection and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    case 'auth/user-mismatch':
      return 'Please select the same Google account that is currently signed in to connect Gmail.';
    case 'auth/too-many-requests':
      return 'Too many sign-in attempts. Please wait a moment and try again.';
    case 'auth/web-storage-unsupported':
      return 'Browser storage is blocked. Enable cookies/storage or exit strict private mode to sign in.';
    case 'auth/redirect-cancelled-by-user':
      return 'Google Sign-In redirect was cancelled before completing.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email address or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email address. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters including letters and numbers.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign in again before performing this action.';
    default:
      break;
  }

  if (lower.includes('access_denied') || lower.includes('403')) {
    return 'Google returned 403 access_denied. Ensure the OAuth consent screen in Google Cloud Console (project basic-cocoa-w4cnq) is published to Production and public sign-in only requests basic identity scopes.';
  }

  if (lower.includes('embedded') && lower.includes('redirect')) {
    return rawMessage;
  }

  return rawMessage || 'Google Sign-In could not be completed. Please try again.';
}

export const signInWithGoogle = async (
  mode: GoogleSignInMode = 'auto'
): Promise<{ user: User | null; redirected: boolean }> => {
  const embedded = isInIframe();
  const mobile = isMobileBrowser();

  if (mode === 'redirect' && embedded) {
    throw new Error(
      'Redirect Sign-In cannot run inside an embedded preview iframe. Open this website directly in your browser tab or use the standard Google Sign-In button.'
    );
  }

  // Prefer redirect on standalone mobile browsers (including Android Chrome) where pop-ups are unreliable.
  // Keep pop-up inside embedded iframes to avoid X-Frame-Options blocks from accounts.google.com.
  const shouldUseRedirect =
    mode === 'redirect' || (mode === 'auto' && mobile && !embedded);

  if (shouldUseRedirect) {
    await signInWithRedirect(auth, publicGoogleProvider);
    return { user: null, redirected: true };
  }

  try {
    const result = await signInWithPopup(auth, publicGoogleProvider);
    return { user: result.user, redirected: false };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';

    // Automatically fall back to redirect when pop-ups are blocked outside an iframe
    if (
      mode === 'auto' &&
      !embedded &&
      (code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, publicGoogleProvider);
      return { user: null, redirected: true };
    }
    throw err;
  }
};

export const resolveGoogleRedirectResult = async (): Promise<User | null> => {
  const result = await getRedirectResult(auth);
  return result?.user ?? null;
};

// Incremental Gmail OAuth authorization (explicitly triggered by authorized staff only)
export const connectGmailWorkspace = async (): Promise<string> => {
  if (!auth.currentUser) {
    throw new Error('Sign in with your PRIME ESPORT account first before connecting Gmail.');
  }

  const provider = createGmailProvider(auth.currentUser.email);
  const result = await reauthenticateWithPopup(auth.currentUser, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken ?? null;

  if (!token) {
    throw new Error(
      'Google did not return a Gmail access token. Confirm you granted Gmail permission and that your Google account is authorized in Google Cloud Console.'
    );
  }

  cachedGmailAccessToken = token;
  return token;
};

export const logoutUser = async (): Promise<void> => {
  cachedGmailAccessToken = null;
  try {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  } catch {
    // non-blocking cookie cleanup
  }
  await signOut(auth);
};

// Email & Password authentication (uses Firebase Auth scrypt/secure hashing & token rotation)
export const registerWithEmailPassword = async (
  email: string,
  password: string,
  displayName: string
): Promise<User> => {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 80) });
  }
  await sendEmailVerification(cred.user).catch(() => {});
  return cred.user;
};

export const signInWithEmailPassword = async (
  email: string,
  password: string
): Promise<User> => {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
};

export const sendPasswordRecoveryEmail = async (email: string): Promise<void> => {
  await sendPasswordResetEmail(auth, email.trim());
};

export const resendVerificationEmail = async (): Promise<void> => {
  if (!auth.currentUser) throw new Error('You must be signed in.');
  await sendEmailVerification(auth.currentUser);
};

export const changeAccountPassword = async (
  currentPassword: string,
  newPassword: string
): Promise<void> => {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No email/password account is signed in.');
  }
  const cred = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, cred);
  await updatePassword(user, newPassword);
};

export const establishServerSessionCookie = async (user: User): Promise<void> => {
  try {
    const idToken = await user.getIdToken();
    await fetch('/api/auth/session', {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${idToken}` },
    });
  } catch {
    // non-blocking session cookie sync
  }
};

export const subscribeToAuth = (
  callback: (user: User | null, gmailToken: string | null) => void
) => {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedGmailAccessToken = null;
      callback(null, null);
    } else {
      callback(user, cachedGmailAccessToken);
    }
  });
};

// Structured Firestore error types & reporter
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Startup connectivity verification (retries once to avoid false-positive offline warnings on cold transport switch)
async function testConnection(): Promise<void> {
  const isOfflineError = (error: unknown): boolean => {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    return code === 'unavailable' || msg.includes('the client is offline');
  };

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (!isOfflineError(error)) return;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
    } catch (retryError) {
      if (isOfflineError(retryError)) {
        console.warn(
          'Firestore backend is temporarily unreachable (offline/unavailable). Retrying automatically when network recovers.'
        );
      }
    }
  }
}
void testConnection();

export function formatTimestamp(value?: Timestamp | Date | string | null): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (value instanceof Timestamp) date = value.toDate();
  else if (value instanceof Date) date = value;
  else if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '—';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}
