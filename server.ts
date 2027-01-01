import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client (API key stays strictly on server)
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('AI service is not configured yet.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Simple in-memory rate limiter (per IP + bucket)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(bucket: string, ip: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  const current = rateBuckets.get(key);
  if (!current || now > current.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (current.count >= maxRequests) return false;
  current.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

const OFFICIAL_BUSINESS_EMAIL = 'primeesportbusiness@gmail.com';
const BOOTSTRAP_OWNER_EMAILS = [
  'mrityunjay.prime69@gmail.com',
  'sbb521523@gmail.com',
  'primeesportbusiness@gmail.com',
];

const CATEGORY_LABELS: Record<string, string> = {
  general: 'General Enquiry',
  software_development: 'Software Development Enquiry',
  digital_innovation: 'Digital Innovation / Project Enquiry',
  technology: 'Technology & R&D',
  projects: 'Projects Enquiry',
  services: 'Digital Services',
  business: 'Business Enquiry',
  esports: 'Esports Division Enquiry',
  partnership: 'Partnership Enquiry',
  support: 'Support Request',
  other: 'Other Enquiry',
};

const CONTACT_CATEGORIES = [
  'general',
  'software_development',
  'digital_innovation',
  'technology',
  'projects',
  'services',
  'business',
  'esports',
  'partnership',
  'support',
  'other',
] as const;

function isEnvSet(val?: string): boolean {
  return Boolean(
    val &&
      val.trim().length > 0 &&
      !val.startsWith('YOUR_') &&
      !val.startsWith('REPLACE_') &&
      !val.startsWith('MY_') &&
      !val.includes('your-verified-domain.com')
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface FirebaseRuntimeConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function readFirebaseConfig(): FirebaseRuntimeConfig | null {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      projectId?: string;
      apiKey?: string;
      firestoreDatabaseId?: string;
    };
    if (!raw.projectId || !raw.apiKey) return null;
    return {
      projectId: raw.projectId,
      apiKey: raw.apiKey,
      firestoreDatabaseId:
        raw.firestoreDatabaseId || 'ai-studio-ad8fc08f-51e4-4611-bc86-d55772828a4d',
    };
  } catch {
    return null;
  }
}

function readFirebaseWebApiKey(): string | null {
  return readFirebaseConfig()?.apiKey ?? null;
}

function getAllowedOwnerEmails(): string[] {
  const ownerEnvConfigured = isEnvSet(process.env.OWNER_EMAIL);
  return ownerEnvConfigured
    ? (process.env.OWNER_EMAIL || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    : BOOTSTRAP_OWNER_EMAILS;
}

// ---- Firestore REST API Helpers (no IAM / service account keys required) ----
type FirestoreRestValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { nullValue: null }
  | { mapValue: { fields: Record<string, FirestoreRestValue> } }
  | { arrayValue: { values: FirestoreRestValue[] } };

interface FirestoreRestDoc {
  name: string;
  fields?: Record<string, FirestoreRestValue>;
  createTime?: string;
  updateTime?: string;
}

function toFirestoreValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function fromFirestoreValue(val?: FirestoreRestValue): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(fromFirestoreValue);
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function fromFirestoreDoc(doc: FirestoreRestDoc): { id: string; data: Record<string, unknown> } {
  const segments = doc.name.split('/');
  const id = segments[segments.length - 1] || '';
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields || {})) {
    data[k] = fromFirestoreValue(v);
  }
  return { id, data };
}

function firestoreDbRoot(cfg: FirebaseRuntimeConfig): string {
  return `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;
}

function firestoreBaseUrl(cfg: FirebaseRuntimeConfig): string {
  return `https://firestore.googleapis.com/v1/${firestoreDbRoot(cfg)}`;
}

async function firestoreCommitCreate(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>,
  serverTimeFields: string[] = ['createdAt'],
  idToken?: string | null
): Promise<{ ok: boolean; status: number; error?: string }> {
  const cfg = readFirebaseConfig();
  if (!cfg) return { ok: false, status: 503, error: 'Database configuration is unavailable on the server.' };
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (idToken) headers.Authorization = `Bearer ${idToken}`;

  const body = {
    writes: [
      {
        update: {
          name: `${firestoreDbRoot(cfg)}/${collectionName}/${docId}`,
          fields: toFirestoreFields(data),
        },
        currentDocument: { exists: false },
        updateTransforms: serverTimeFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        })),
      },
    ],
  };

  const res = await fetch(`${firestoreBaseUrl(cfg)}:commit?key=${encodeURIComponent(cfg.apiKey)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, status: res.status, error: errText.slice(0, 300) };
  }
  return { ok: true, status: 200 };
}

async function firestoreGetDoc(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<{ ok: boolean; status: number; doc?: { id: string; data: Record<string, unknown> } }> {
  const cfg = readFirebaseConfig();
  if (!cfg) return { ok: false, status: 503 };
  const res = await fetch(
    `${firestoreBaseUrl(cfg)}/${collectionName}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    }
  );
  if (!res.ok) return { ok: false, status: res.status };
  const json = (await res.json()) as FirestoreRestDoc;
  return { ok: true, status: 200, doc: fromFirestoreDoc(json) };
}

async function firestoreListCollection(
  collectionName: string,
  idToken: string,
  maxDocs = 1000
): Promise<{ ok: boolean; status: number; docs: Array<{ id: string; data: Record<string, unknown> }> }> {
  const cfg = readFirebaseConfig();
  if (!cfg) return { ok: false, status: 503, docs: [] };
  const allDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  let pageToken = '';

  while (allDocs.length < maxDocs) {
    const pageSize = Math.min(300, maxDocs - allDocs.length);
    const params = new URLSearchParams({
      key: cfg.apiKey,
      pageSize: String(pageSize),
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res = await fetch(`${firestoreBaseUrl(cfg)}/${collectionName}?${params.toString()}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });

    if (!res.ok) {
      return { ok: false, status: res.status, docs: allDocs };
    }

    const body = (await res.json()) as {
      documents?: FirestoreRestDoc[];
      nextPageToken?: string;
    };
    for (const d of body.documents || []) {
      allDocs.push(fromFirestoreDoc(d));
    }
    if (!body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }

  return { ok: true, status: 200, docs: allDocs };
}

async function firestoreCommitUpdate(
  collectionName: string,
  docId: string,
  fieldsData: Record<string, unknown>,
  serverTimeFields: string[],
  idToken: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  const cfg = readFirebaseConfig();
  if (!cfg) return { ok: false, status: 503, error: 'Database configuration is unavailable.' };

  const fieldPaths = Object.keys(fieldsData);
  const body = {
    writes: [
      {
        update: {
          name: `${firestoreDbRoot(cfg)}/${collectionName}/${docId}`,
          fields: toFirestoreFields(fieldsData),
        },
        updateMask: { fieldPaths },
        updateTransforms: serverTimeFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        })),
        currentDocument: { exists: true },
      },
    ],
  };

  const res = await fetch(`${firestoreBaseUrl(cfg)}:commit?key=${encodeURIComponent(cfg.apiKey)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, status: res.status, error: errText.slice(0, 300) };
  }
  return { ok: true, status: 200 };
}

async function firestoreDeleteDoc(
  collectionName: string,
  docId: string,
  idToken: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  const cfg = readFirebaseConfig();
  if (!cfg) return { ok: false, status: 503, error: 'Database configuration is unavailable.' };

  const res = await fetch(
    `${firestoreBaseUrl(cfg)}/${collectionName}/${encodeURIComponent(docId)}?key=${encodeURIComponent(cfg.apiKey)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return { ok: false, status: res.status, error: errText.slice(0, 300) };
  }
  return { ok: true, status: 200 };
}

async function writeServerAuditLog(
  caller: { uid: string; email: string; idToken: string },
  action: string,
  resourceType: string,
  resourceId: string,
  summary: string
): Promise<void> {
  try {
    const logId = crypto.randomUUID().replace(/-/g, '');
    await firestoreCommitCreate(
      'auditLogs',
      logId,
      {
        actorUid: caller.uid,
        actorEmail: caller.email.slice(0, 200),
        action: action.slice(0, 80),
        resourceType: resourceType.slice(0, 60),
        resourceId: resourceId.slice(0, 128),
        summary: summary.slice(0, 500),
      },
      ['createdAt'],
      caller.idToken
    );
  } catch {
    // Non-blocking audit record
  }
}

async function verifyStaffCaller(
  req: Request,
  allowedRoles: Array<'owner' | 'admin' | 'moderator'>
): Promise<
  | { ok: true; uid: string; email: string; role: string; idToken: string }
  | { ok: false; status: number; error: string }
> {
  const idToken = extractBearerToken(req);
  if (!idToken) {
    return { ok: false, status: 401, error: 'Authentication required. Please sign in.' };
  }
  const firebaseApiKey = readFirebaseWebApiKey();
  if (!firebaseApiKey) {
    return { ok: false, status: 503, error: 'Authentication service is unavailable.' };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) {
      return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
    }
    const lookupData = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const account = lookupData.users?.[0];
    if (!account?.localId || !account.email) {
      return { ok: false, status: 401, error: 'Unable to verify authenticated account.' };
    }
    if (!account.emailVerified) {
      return { ok: false, status: 403, error: 'A verified email account is required for admin access.' };
    }

    const emailLower = account.email.trim().toLowerCase();
    const ownerEmails = getAllowedOwnerEmails();
    let role = '';

    if (ownerEmails.includes(emailLower)) {
      role = 'owner';
    } else {
      const adminDoc = await firestoreGetDoc('admins', account.localId, idToken);
      if (adminDoc.ok && adminDoc.doc?.data && typeof adminDoc.doc.data.role === 'string') {
        role = adminDoc.doc.data.role;
      }
    }

    if (!allowedRoles.includes(role as 'owner' | 'admin' | 'moderator')) {
      return { ok: false, status: 403, error: 'Insufficient permissions. Owner or Admin access is required.' };
    }

    return { ok: true, uid: account.localId, email: account.email, role, idToken };
  } catch {
    return { ok: false, status: 502, error: 'Unable to verify staff authorization.' };
  }
}

function sanitizeText(value: string, preserveNewlines = false): string {
  const cleaned = preserveNewlines
    ? value.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    : value.replace(/[\x00-\x1F\x7F]+/g, ' ');
  return cleaned.trim();
}

function generateReferenceId(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `PE-${y}${m}${d}-${rand}`;
}

function hashContactPayload(email: string, category: string, subject: string, message: string, sourceForm = ''): string {
  return crypto
    .createHash('sha256')
    .update(`${email.toLowerCase().trim()}|${category}|${sourceForm.trim().toLowerCase()}|${subject.trim()}|${message.trim()}`)
    .digest('hex');
}

// In-memory duplicate-submission guards (pruned automatically)
const recentContactHashes = new Map<string, number>();
const sentEnquiryIds = new Map<string, number>();
const submissionIdempotencyMap = new Map<
  string,
  { submissionId: string; referenceId: string; submittedAt: string; ts: number }
>();

function pruneMap(map: Map<string, number>, maxAgeMs: number): void {
  const cutoff = Date.now() - maxAgeMs;
  for (const [k, ts] of map.entries()) {
    if (ts < cutoff) map.delete(k);
  }
}

function pruneIdempotencyMap(maxAgeMs: number): void {
  const cutoff = Date.now() - maxAgeMs;
  for (const [k, entry] of submissionIdempotencyMap.entries()) {
    if (entry.ts < cutoff) submissionIdempotencyMap.delete(k);
  }
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function toBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

const analyzeImageSchema = z.object({
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  dataBase64: z.string().min(16).max(12_000_000),
  prompt: z.string().min(3).max(2000),
});

const deepThinkSchema = z.object({
  prompt: z.string().min(5).max(4000),
  context: z.string().max(4000).optional(),
});

const sendEmailSchema = z.object({
  to: z.string().email().max(200),
  subject: z.string().min(1).max(200),
  body: z.string().min(1).max(10000),
});

const contactValidateSchema = z.object({
  name: z.string().trim().min(1, 'Full name is required.').max(100),
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  phone: z.string().trim().max(40).regex(/^[0-9+\-() .\s]*$/, 'Please enter a valid phone number.').optional(),
  organization: z.string().trim().max(120).optional(),
  category: z.enum(CONTACT_CATEGORIES),
  sourceForm: z.string().trim().min(1).max(100).optional(),
  sourcePath: z.string().trim().max(120).optional(),
  subject: z.string().trim().min(1, 'Subject is required.').max(160),
  message: z.string().trim().min(5, 'Message must be at least 5 characters.').max(4000),
  website: z.string().max(200).optional(), // Honeypot field — must remain empty
  idempotencyKey: z.string().trim().max(128).optional(),
  extraDetails: z.record(z.string().max(60), z.string().max(200)).optional(),
});

const contactSendSchema = contactValidateSchema.extend({
  enquiryId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  submittedAtIso: z.string().max(64).optional(),
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

// Baseline security headers (avoid X-Frame-Options so preview iframe works)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// ---- Health & Honest Configuration Status ----
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'prime-esport-web', timestamp: new Date().toISOString() });
});

app.get('/api/system/config-status', (_req: Request, res: Response) => {
  res.json({
    firebaseAuth: true,
    firestoreDatabase: true,
    centralSubmissionInbox: true,
    emailDeliveryRequired: false,
    gmailOAuthProxy: true,
    geminiAI: isEnvSet(process.env.GEMINI_API_KEY),
    geminiModel: 'gemini-helium',
    standaloneGoogleOAuth: isEnvSet(process.env.GOOGLE_CLIENT_ID) && isEnvSet(process.env.GOOGLE_CLIENT_SECRET),
    resendEmail: isEnvSet(process.env.RESEND_API_KEY) && isEnvSet(process.env.EMAIL_FROM),
    ownerBootstrapConfigured: isEnvSet(process.env.OWNER_EMAIL) && isEnvSet(process.env.OWNER_SETUP_TOKEN),
    cloudflareD1PackageIncluded: true,
    productionUrlConfigured: isEnvSet(process.env.APP_URL),
    sessionCookiesEnabled: true,
    avatarUploadEnabled: true,
  });
});

// ---- Signed HttpOnly Session Cookie Utilities ----
const SESSION_COOKIE_NAME = 'prime_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!raw) return out;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function signSessionToken(uid: string, expiresAt: number): string {
  const payload = Buffer.from(JSON.stringify({ uid, exp: expiresAt }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionCookie(token?: string): { uid: string; exp: number } | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return { uid: parsed.uid, exp: parsed.exp };
  } catch {
    return null;
  }
}

app.post('/api/auth/session', async (req: Request, res: Response) => {
  const caller = await verifyCallerFirebaseToken(req);
  if (!caller) {
    return res.status(401).json({ error: 'Valid authentication token required.' });
  }
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const cookieValue = signSessionToken(caller.uid, expiresAt);
  const cookieFlags = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(cookieValue)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    IS_PROD ? 'SameSite=None' : 'SameSite=Lax',
    ...(IS_PROD ? ['Secure'] : []),
  ].join('; ');
  res.setHeader('Set-Cookie', cookieFlags);
  return res.json({
    active: true,
    uid: caller.uid,
    expiresAt: new Date(expiresAt).toISOString(),
  });
});

app.post('/api/auth/logout', (_req: Request, res: Response) => {
  const clearFlags = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'Max-Age=0',
    IS_PROD ? 'SameSite=None' : 'SameSite=Lax',
    ...(IS_PROD ? ['Secure'] : []),
  ].join('; ');
  res.setHeader('Set-Cookie', clearFlags);
  return res.json({ loggedOut: true });
});

app.get('/api/auth/session-status', (req: Request, res: Response) => {
  const cookies = parseCookies(req);
  const verified = verifySessionCookie(cookies[SESSION_COOKIE_NAME]);
  if (!verified) {
    return res.json({ active: false });
  }
  return res.json({
    active: true,
    expiresAt: new Date(verified.exp).toISOString(),
  });
});

// ---- Server-Side Owner Verification for Sensitive Role Changes ----
const ALLOWED_PERMISSION_KEYS = [
  'manage_users',
  'manage_community',
  'moderate_messages',
  'manage_tournaments',
  'manage_announcements',
  'manage_content',
  'manage_reports',
  'manage_support',
  'view_audit_logs',
  'suspend_accounts',
  'manage_settings',
];

const roleVerifyActionSchema = z.object({
  action: z.enum(['assign_role', 'suspend_account', 'restore_account']).optional(),
  targetUid: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  targetEmail: z.string().email().max(200).optional(),
  targetCurrentRole: z.string().max(64).optional(),
  nextRole: z.string().min(1).max(64).optional(),
  role: z.string().min(1).max(64).optional(),
  permissions: z.array(z.string()).max(20).optional(),
});

app.post('/api/admin/roles/verify-action', async (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit('role-verify', ip, 30, 60_000)) {
    return res.status(429).json({ error: 'Too many role change requests. Please wait a moment.' });
  }

  const idToken = extractBearerToken(req);
  if (!idToken) {
    return res.status(401).json({ error: 'Owner authentication token required.' });
  }

  const firebaseApiKey = readFirebaseWebApiKey();
  if (!firebaseApiKey) {
    return res.status(503).json({ error: 'Firebase configuration unavailable on server.' });
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) {
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
    const lookupData = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const account = lookupData.users?.[0];
    if (!account?.localId || !account.email || !account.emailVerified) {
      return res.status(403).json({ error: 'A verified Owner account is required.' });
    }

    const verifiedEmail = account.email.trim().toLowerCase();
    const ownerEnvConfigured = isEnvSet(process.env.OWNER_EMAIL);
    const allowedOwnerEmails = ownerEnvConfigured
      ? (process.env.OWNER_EMAIL || '')
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      : BOOTSTRAP_OWNER_EMAILS;

    if (!allowedOwnerEmails.includes(verifiedEmail)) {
      return res.status(403).json({ error: 'Only the verified platform Owner can modify roles or permissions.' });
    }

    const parsed = roleVerifyActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid role assignment payload.' });
    }

    const {
      action = 'assign_role',
      targetUid,
      targetEmail,
      targetCurrentRole,
      nextRole: rawNextRole,
      role: rawRoleAlias,
      permissions = [],
    } = parsed.data;
    const nextRole = rawNextRole || rawRoleAlias;

    if (action === 'assign_role' && !nextRole) {
      return res.status(400).json({ error: 'Target role is required for role assignment.' });
    }

    // Prevent accidental Owner demotion/removal/suspension
    if (targetUid === account.localId || targetCurrentRole === 'owner') {
      return res.status(400).json({ error: 'The Owner account cannot be demoted, suspended, or stripped of authority.' });
    }
    if (targetEmail && allowedOwnerEmails.includes(targetEmail.trim().toLowerCase())) {
      return res.status(400).json({ error: 'Cannot alter the role of a protected Owner account.' });
    }

    // Prevent creating unauthorized duplicate Owners
    if (nextRole === 'owner') {
      return res.status(400).json({ error: 'Unauthorized duplicate Owner assignment is blocked.' });
    }

    const validPerms = permissions.filter((p) => ALLOWED_PERMISSION_KEYS.includes(p));
    return res.json({
      ok: true,
      approved: true,
      action,
      actorUid: account.localId,
      verifiedAt: new Date().toISOString(),
      nextRole: nextRole || targetCurrentRole || 'member',
      permissions: validPerms,
      sanitizedPermissions: validPerms,
    });
  } catch (err: unknown) {
    console.error('[role-verify-action]', err instanceof Error ? err.message : 'Error');
    return res.status(502).json({ error: 'Unable to verify role change request.' });
  }
});

// ---- Server-Side Owner Role Verification (cryptographically verifies Firebase ID token) ----
app.post('/api/auth/verify-owner', async (req: Request, res: Response) => {
  const idToken = extractBearerToken(req);
  if (!idToken) {
    return res.status(401).json({ error: 'Authentication token required.' });
  }

  const firebaseApiKey = readFirebaseWebApiKey();
  if (!firebaseApiKey) {
    return res.status(503).json({ error: 'Firebase configuration unavailable on server.' });
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!lookupRes.ok) {
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }

    const lookupData = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const account = lookupData.users?.[0];
    if (!account?.localId || !account.email) {
      return res.status(401).json({ error: 'Unable to verify authenticated account.' });
    }

    const verifiedEmail = account.email.trim().toLowerCase();
    const emailVerified = Boolean(account.emailVerified);
    const ownerEnvConfigured = isEnvSet(process.env.OWNER_EMAIL);

    const allowedOwnerEmails = ownerEnvConfigured
      ? (process.env.OWNER_EMAIL || '')
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      : BOOTSTRAP_OWNER_EMAILS;

    const isOwner = emailVerified && allowedOwnerEmails.includes(verifiedEmail);

    return res.json({
      uid: account.localId,
      emailVerified,
      isOwner,
      ownerEnvConfigured,
      mismatch: ownerEnvConfigured && !isOwner,
      message: isOwner
        ? 'Verified Owner account confirmed.'
        : ownerEnvConfigured
          ? 'The signed-in account does not match the configured OWNER_EMAIL.'
          : 'Standard User account.',
    });
  } catch (err: unknown) {
    console.error('[verify-owner]', err instanceof Error ? err.message : 'Verification error');
    return res.status(502).json({ error: 'Unable to verify account right now.' });
  }
});

// ---- CENTRAL SUBMISSION INBOX: Universal Public Form Save API (No Email Dependency) ----
app.post('/api/submissions', async (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit('public-submissions', ip, 20, 10 * 60_000)) {
    return res.status(429).json({
      ok: false,
      saved: false,
      error: 'Too many submissions. Please wait a few minutes and try again.',
    });
  }

  const parsed = contactValidateSchema.safeParse(req.body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    const firstMsg =
      Object.values(fieldErrors).flat().find(Boolean) ||
      'Please check your form details and try again.';
    return res.status(400).json({ ok: false, saved: false, error: firstMsg, details: fieldErrors });
  }

  // Honeypot anti-spam check
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return res.status(400).json({ ok: false, saved: false, error: 'Submission could not be processed.' });
  }

  const name = sanitizeText(parsed.data.name).slice(0, 100);
  const email = sanitizeText(parsed.data.email).toLowerCase().slice(0, 200);
  const phone = parsed.data.phone ? sanitizeText(parsed.data.phone).slice(0, 40) : '';
  const organization = parsed.data.organization ? sanitizeText(parsed.data.organization).slice(0, 120) : '';
  const category = parsed.data.category;
  const sourceForm = sanitizeText(
    parsed.data.sourceForm || CATEGORY_LABELS[category] || 'Contact Us / General Enquiry'
  ).slice(0, 100);
  const rawPath = parsed.data.sourcePath ? sanitizeText(parsed.data.sourcePath).slice(0, 120) : '/contact';
  const sourcePath = rawPath.startsWith('/') ? rawPath : '/contact';
  const subject = sanitizeText(parsed.data.subject).slice(0, 160);
  const message = sanitizeText(parsed.data.message, true).slice(0, 4000);

  if (!name || !subject || message.length < 5) {
    return res.status(400).json({
      ok: false,
      saved: false,
      error: 'Name, subject, and a message of at least 5 characters are required.',
    });
  }

  // Idempotency key guard for duplicate clicks on the same submission attempt
  pruneIdempotencyMap(30 * 60_000);
  const idempotencyKey = parsed.data.idempotencyKey?.trim();
  if (idempotencyKey) {
    const existing = submissionIdempotencyMap.get(idempotencyKey);
    if (existing) {
      return res.json({
        ok: true,
        saved: true,
        duplicate: true,
        submissionId: existing.submissionId,
        referenceId: existing.referenceId,
        submittedAt: existing.submittedAt,
        status: 'new',
        message: 'Submission Received Successfully',
      });
    }
  }

  // Duplicate payload content guard (2-minute window)
  pruneMap(recentContactHashes, 2 * 60_000);
  const payloadHash = hashContactPayload(email, category, subject, message, sourceForm);
  if (recentContactHashes.has(payloadHash)) {
    return res.status(409).json({
      ok: false,
      saved: false,
      code: 'DUPLICATE_SUBMISSION',
      error: 'This exact submission was already received moments ago. Please avoid submitting duplicates.',
    });
  }

  // Sanitize optional extraDetails map (max 15 keys, flat strings)
  let cleanExtra: Record<string, string> | undefined;
  if (parsed.data.extraDetails && typeof parsed.data.extraDetails === 'object') {
    const entries = Object.entries(parsed.data.extraDetails).slice(0, 15);
    const out: Record<string, string> = {};
    for (const [k, v] of entries) {
      const ck = sanitizeText(String(k)).replace(/[^a-zA-Z0-9_ -]/g, '').slice(0, 60);
      const cv = sanitizeText(String(v), true).slice(0, 200);
      if (ck && cv) out[ck] = cv;
    }
    if (Object.keys(out).length > 0) cleanExtra = out;
  }

  const submissionId = crypto.randomUUID().replace(/-/g, '');
  const referenceId = generateReferenceId();
  const submittedAt = new Date().toISOString();

  const firestoreDoc: Record<string, unknown> = {
    name,
    email,
    category,
    sourceForm,
    sourcePath,
    referenceId,
    subject,
    message,
    status: 'new',
  };
  if (phone) firestoreDoc.phone = phone;
  if (organization) firestoreDoc.organization = organization;
  if (cleanExtra) firestoreDoc.extraDetails = cleanExtra;

  try {
    const commitRes = await firestoreCommitCreate(
      'contactMessages',
      submissionId,
      firestoreDoc,
      ['createdAt', 'updatedAt']
    );

    if (!commitRes.ok) {
      console.error('[submissions] Firestore commit failed:', commitRes.status, commitRes.error);
      return res.status(502).json({
        ok: false,
        saved: false,
        error: 'Unable to save your submission to the database right now. Please try again.',
      });
    }

    recentContactHashes.set(payloadHash, Date.now());
    if (idempotencyKey) {
      submissionIdempotencyMap.set(idempotencyKey, {
        submissionId,
        referenceId,
        submittedAt,
        ts: Date.now(),
      });
    }

    return res.status(201).json({
      ok: true,
      saved: true,
      submissionId,
      referenceId,
      submittedAt,
      status: 'new',
      message: 'Submission Received Successfully',
    });
  } catch (err: unknown) {
    console.error('[submissions] Unexpected error:', err instanceof Error ? err.message : 'Error');
    return res.status(502).json({
      ok: false,
      saved: false,
      error: 'Unable to save your submission right now. Please try again.',
    });
  }
});

// ---- CENTRAL SUBMISSION INBOX: Protected Admin Read / Update / Delete ----
function mapTicketStatusToInbox(status: string): 'new' | 'reviewed' | 'replied' | 'archived' {
  switch (status) {
    case 'open':
      return 'new';
    case 'in_progress':
    case 'waiting_user':
      return 'reviewed';
    case 'resolved':
      return 'replied';
    case 'closed':
      return 'archived';
    default:
      return 'new';
  }
}

function mapRegistrationStatusToInbox(status: string): 'new' | 'reviewed' | 'replied' | 'archived' {
  switch (status) {
    case 'pending':
      return 'new';
    case 'approved':
      return 'replied';
    case 'rejected':
    case 'withdrawn':
      return 'archived';
    default:
      return 'new';
  }
}

app.get('/api/admin/submissions', async (req: Request, res: Response) => {
  const authResult = await verifyStaffCaller(req, ['owner', 'admin', 'moderator']);
  if (!authResult.ok) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  const canReadUsers = authResult.role === 'owner' || authResult.role === 'admin';
  const canDelete = authResult.role === 'owner' || authResult.role === 'admin';

  try {
    const [msgRes, ticketRes, regRes, userRes] = await Promise.all([
      firestoreListCollection('contactMessages', authResult.idToken, 1000),
      firestoreListCollection('supportTickets', authResult.idToken, 500),
      firestoreListCollection('registrations', authResult.idToken, 500),
      canReadUsers
        ? firestoreListCollection('users', authResult.idToken, 500)
        : Promise.resolve({ ok: true, status: 200, docs: [] }),
    ]);

    const asStr = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
    const asOptStr = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);

    const userEmailByUid = new Map<string, string>();
    const userNameByUid = new Map<string, string>();
    for (const u of userRes.docs) {
      const uid = asStr(u.data.uid, u.id);
      if (asStr(u.data.email)) userEmailByUid.set(uid, asStr(u.data.email));
      if (asStr(u.data.displayName)) userNameByUid.set(uid, asStr(u.data.displayName));
    }

    const items: Array<Record<string, unknown>> = [];

    // 1. Direct form submissions (contactMessages)
    for (const doc of msgRes.docs) {
      const d = doc.data;
      const category = asStr(d.category, 'general');
      const status = asStr(d.status, 'new');
      const sourceForm = asStr(d.sourceForm, CATEGORY_LABELS[category] || 'Contact Us / General Enquiry');
      items.push({
        uid: `contactMessages:${doc.id}`,
        id: doc.id,
        sourceCollection: 'contactMessages',
        sourceType: 'enquiry',
        referenceId: asStr(d.referenceId, doc.id),
        name: asStr(d.name, 'Unknown Submitter'),
        email: asStr(d.email),
        phone: asOptStr(d.phone),
        organization: asOptStr(d.organization),
        category,
        sourceForm,
        sourcePath: asOptStr(d.sourcePath) || '/contact',
        subject: asStr(d.subject, '(No subject)'),
        message: asStr(d.message),
        status: ['new', 'reviewed', 'replied', 'archived'].includes(status) ? status : 'new',
        originalStatus: status,
        previousStatus: asOptStr(d.previousStatus),
        extraDetails:
          d.extraDetails && typeof d.extraDetails === 'object' && !Array.isArray(d.extraDetails)
            ? d.extraDetails
            : undefined,
        createdAtIso: asOptStr(d.createdAt) || null,
        updatedAtIso: asOptStr(d.updatedAt) || asOptStr(d.createdAt) || null,
        reviewedAtIso: asOptStr(d.reviewedAt) || null,
        repliedAtIso: asOptStr(d.repliedAt) || null,
        archivedAtIso: asOptStr(d.archivedAt) || null,
        canUpdateStatus: true,
        canDelete,
      });
    }

    // 2. Support Tickets (read live from supportTickets — zero duplicates)
    for (const doc of ticketRes.docs) {
      const d = doc.data;
      const origStatus = asStr(d.status, 'open');
      const userId = asStr(d.userId);
      items.push({
        uid: `supportTickets:${doc.id}`,
        id: doc.id,
        sourceCollection: 'supportTickets',
        sourceType: 'support_ticket',
        referenceId: asStr(d.ticketNumber, doc.id),
        name: userNameByUid.get(userId) || asStr(d.userEmail) || 'Registered User',
        email: asStr(d.userEmail) || userEmailByUid.get(userId) || '',
        category: asStr(d.category, 'support'),
        sourceForm: 'Support Ticket Form',
        sourcePath: '/dashboard',
        subject: asStr(d.subject, '(Support Ticket)'),
        message: asStr(d.description),
        status: mapTicketStatusToInbox(origStatus),
        originalStatus: origStatus,
        extraDetails: {
          Priority: asStr(d.priority, 'normal'),
          'Ticket Status': origStatus.replace(/_/g, ' '),
        },
        createdAtIso: asOptStr(d.createdAt) || null,
        updatedAtIso: asOptStr(d.updatedAt) || asOptStr(d.createdAt) || null,
        canUpdateStatus: true,
        canDelete,
      });
    }

    // 3. Tournament & Competition Registrations (read live from registrations — zero duplicates)
    for (const doc of regRes.docs) {
      const d = doc.data;
      const origStatus = asStr(d.status, 'pending');
      const targetType = asStr(d.targetType, 'tournament');
      const userId = asStr(d.userId);
      const extra: Record<string, string> = {
        'Event Type': targetType,
        'Event Title': asStr(d.targetTitle),
        'In-Game ID': asStr(d.inGameId),
      };
      if (asStr(d.teamName)) extra['Team Name'] = asStr(d.teamName);
      extra['Registration Status'] = origStatus;

      items.push({
        uid: `registrations:${doc.id}`,
        id: doc.id,
        sourceCollection: 'registrations',
        sourceType: 'tournament_registration',
        referenceId: `REG-${doc.id.slice(0, 8).toUpperCase()}`,
        name: asStr(d.participantName, 'Participant'),
        email: userEmailByUid.get(userId) || '',
        category: targetType === 'competition' ? 'competition_registration' : 'tournament_registration',
        sourceForm: targetType === 'competition' ? 'Competition Registration Form' : 'Tournament Registration Form',
        sourcePath: '/esports',
        subject: `${targetType === 'competition' ? 'Competition' : 'Tournament'}: ${asStr(d.targetTitle)}`,
        message: `Participant ${asStr(d.participantName)} (In-Game ID: ${asStr(d.inGameId)})${asStr(d.teamName) ? `, Team: ${asStr(d.teamName)}` : ''} registered for ${asStr(d.targetTitle)}.`,
        status: mapRegistrationStatusToInbox(origStatus),
        originalStatus: origStatus,
        extraDetails: extra,
        createdAtIso: asOptStr(d.createdAt) || null,
        updatedAtIso: asOptStr(d.updatedAt) || asOptStr(d.createdAt) || null,
        canUpdateStatus: true,
        canDelete,
      });
    }

    // 4. User Registrations (Owner/Admin only — read live from users — zero duplicates)
    if (canReadUsers) {
      for (const doc of userRes.docs) {
        const d = doc.data;
        const role = asStr(d.role, 'user');
        const suspended = Boolean(d.suspended);
        const origStatus = suspended ? 'suspended' : d.deletionRequested ? 'deletion_requested' : 'active';
        items.push({
          uid: `users:${doc.id}`,
          id: doc.id,
          sourceCollection: 'users',
          sourceType: 'user_registration',
          referenceId: `USR-${doc.id.slice(0, 8).toUpperCase()}`,
          name: asStr(d.displayName, 'User'),
          email: asStr(d.email),
          category: 'user_registration',
          sourceForm: 'User Account Registration',
          sourcePath: '/auth',
          subject: `Account Registered: ${asStr(d.displayName, asStr(d.email))}`,
          message: `Account created for ${asStr(d.displayName)} (${asStr(d.email)}). Current role: ${role}.${asStr(d.bio) ? `\nBio: ${asStr(d.bio)}` : ''}`,
          status: suspended ? 'archived' : 'reviewed',
          originalStatus: origStatus,
          extraDetails: {
            Role: role,
            Visibility: asStr(d.profileVisibility, 'public'),
            'Account Status': origStatus.replace(/_/g, ' '),
          },
          createdAtIso: asOptStr(d.createdAt) || null,
          updatedAtIso: asOptStr(d.updatedAt) || asOptStr(d.createdAt) || null,
          canUpdateStatus: false,
          canDelete: false,
        });
      }
    }

    // Sort newest first by default
    items.sort((a, b) => {
      const ta = a.createdAtIso ? new Date(String(a.createdAtIso)).getTime() : 0;
      const tb = b.createdAtIso ? new Date(String(b.createdAtIso)).getTime() : 0;
      return tb - ta;
    });

    const counts = {
      total: items.length,
      new: items.filter((i) => i.status === 'new').length,
      reviewed: items.filter((i) => i.status === 'reviewed').length,
      replied: items.filter((i) => i.status === 'replied').length,
      archived: items.filter((i) => i.status === 'archived').length,
      enquiries: msgRes.docs.length,
      supportTickets: ticketRes.docs.length,
      tournamentRegistrations: regRes.docs.length,
      userRegistrations: userRes.docs.length,
    };

    return res.json({
      ok: true,
      submissions: items,
      counts,
      role: authResult.role,
      canDelete,
      canReadUsers,
    });
  } catch (err: unknown) {
    console.error('[admin-submissions]', err instanceof Error ? err.message : 'Error');
    return res.status(502).json({ error: 'Unable to load submissions from the database.' });
  }
});

const patchSubmissionSchema = z.object({
  status: z.enum([
    'new',
    'reviewed',
    'replied',
    'archived',
    'restore',
    'open',
    'in_progress',
    'waiting_user',
    'resolved',
    'closed',
    'pending',
    'approved',
    'rejected',
    'withdrawn',
  ]),
});

app.patch('/api/admin/submissions/:collection/:id', async (req: Request, res: Response) => {
  const authResult = await verifyStaffCaller(req, ['owner', 'admin', 'moderator']);
  if (!authResult.ok) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  const col = String(req.params.collection || '');
  const id = String(req.params.id || '');
  if (!['contactMessages', 'supportTickets', 'registrations'].includes(col)) {
    return res.status(400).json({ error: 'Invalid submission collection.' });
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    return res.status(400).json({ error: 'Invalid submission ID.' });
  }

  const parsed = patchSubmissionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid status value.' });
  }

  const requestedStatus = parsed.data.status;

  try {
    if (col === 'contactMessages') {
      const current = await firestoreGetDoc('contactMessages', id, authResult.idToken);
      if (!current.ok || !current.doc) {
        return res.status(current.status === 404 ? 404 : 403).json({
          error: current.status === 404 ? 'Submission not found.' : 'Unable to read submission.',
        });
      }

      const currentStatus =
        typeof current.doc.data.status === 'string' ? current.doc.data.status : 'new';
      const savedPrev =
        typeof current.doc.data.previousStatus === 'string'
          ? current.doc.data.previousStatus
          : 'new';

      let targetStatus = requestedStatus;
      if (requestedStatus === 'restore') {
        targetStatus = savedPrev && savedPrev !== 'archived' ? (savedPrev as typeof requestedStatus) : 'new';
      }

      if (!['new', 'reviewed', 'replied', 'archived'].includes(targetStatus)) {
        return res.status(400).json({ error: 'Invalid enquiry status.' });
      }

      const fieldsData: Record<string, unknown> = { status: targetStatus };
      const serverTimeFields = ['updatedAt'];

      if (targetStatus === 'archived' && currentStatus !== 'archived') {
        fieldsData.previousStatus = currentStatus;
        serverTimeFields.push('archivedAt');
      } else if (targetStatus === 'reviewed') {
        serverTimeFields.push('reviewedAt');
      } else if (targetStatus === 'replied') {
        serverTimeFields.push('repliedAt');
      }

      const upd = await firestoreCommitUpdate(
        'contactMessages',
        id,
        fieldsData,
        serverTimeFields,
        authResult.idToken
      );
      if (!upd.ok) {
        console.error('[admin-submissions PATCH]', upd.status, upd.error);
        return res.status(upd.status === 403 ? 403 : 502).json({
          error: 'Could not update submission status.',
        });
      }

      await writeServerAuditLog(
        authResult,
        'update_submission_status',
        'contactMessages',
        id,
        `Updated submission ${id} status from ${currentStatus} to ${targetStatus}`
      );
      return res.json({ ok: true, status: targetStatus });
    }

    if (col === 'supportTickets') {
      const mapped =
        requestedStatus === 'reviewed'
          ? 'in_progress'
          : requestedStatus === 'replied'
            ? 'resolved'
            : requestedStatus === 'archived'
              ? 'closed'
              : requestedStatus === 'restore' || requestedStatus === 'new'
                ? 'open'
                : requestedStatus;
      if (!['open', 'in_progress', 'waiting_user', 'resolved', 'closed'].includes(mapped)) {
        return res.status(400).json({ error: 'Invalid support ticket status.' });
      }
      const upd = await firestoreCommitUpdate(
        'supportTickets',
        id,
        { status: mapped },
        ['updatedAt'],
        authResult.idToken
      );
      if (!upd.ok) return res.status(502).json({ error: 'Could not update support ticket status.' });
      await writeServerAuditLog(authResult, 'update_status', 'supportTickets', id, `Set ticket ${id} to ${mapped}`);
      return res.json({ ok: true, status: mapped });
    }

    if (col === 'registrations') {
      const mapped =
        requestedStatus === 'replied'
          ? 'approved'
          : requestedStatus === 'archived'
            ? 'rejected'
            : requestedStatus === 'new' || requestedStatus === 'restore' || requestedStatus === 'reviewed'
              ? 'pending'
              : requestedStatus;
      if (!['pending', 'approved', 'rejected', 'withdrawn'].includes(mapped)) {
        return res.status(400).json({ error: 'Invalid registration status.' });
      }
      const upd = await firestoreCommitUpdate(
        'registrations',
        id,
        { status: mapped },
        ['updatedAt'],
        authResult.idToken
      );
      if (!upd.ok) return res.status(502).json({ error: 'Could not update registration status.' });
      await writeServerAuditLog(authResult, 'update_status', 'registrations', id, `Set registration ${id} to ${mapped}`);
      return res.json({ ok: true, status: mapped });
    }

    return res.status(400).json({ error: 'Unsupported collection.' });
  } catch (err: unknown) {
    console.error('[admin-submissions PATCH err]', err instanceof Error ? err.message : 'Error');
    return res.status(502).json({ error: 'Unable to update submission status right now.' });
  }
});

app.delete('/api/admin/submissions/:collection/:id', async (req: Request, res: Response) => {
  const authResult = await verifyStaffCaller(req, ['owner', 'admin']);
  if (!authResult.ok) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  const col = String(req.params.collection || '');
  const id = String(req.params.id || '');
  if (!['contactMessages', 'supportTickets', 'registrations'].includes(col)) {
    return res.status(400).json({ error: 'Invalid submission collection.' });
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
    return res.status(400).json({ error: 'Invalid submission ID.' });
  }

  const del = await firestoreDeleteDoc(col, id, authResult.idToken);
  if (!del.ok) {
    return res.status(del.status === 403 ? 403 : 502).json({ error: 'Could not delete submission.' });
  }
  await writeServerAuditLog(authResult, 'delete_submission', col, id, `Deleted ${col}/${id}`);
  return res.json({ ok: true, deleted: true });
});

// ---- Contact Pre-Validation, Spam Honeypot, Duplicate & Rate-Limit Gate ----
app.post('/api/contact/validate', (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit('contact-validate', ip, 10, 60_000)) {
    return res.status(429).json({ error: 'Too many submissions. Please wait a minute and try again.' });
  }

  const parsed = contactValidateSchema.safeParse(req.body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    const firstMsg =
      Object.values(fieldErrors).flat().find(Boolean) ||
      'Please check your form details and try again.';
    return res.status(400).json({ error: firstMsg, details: fieldErrors });
  }

  // Honeypot anti-spam check
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return res.status(400).json({ error: 'Submission could not be processed.' });
  }

  pruneMap(recentContactHashes, 2 * 60_000);
  const hash = hashContactPayload(
    parsed.data.email,
    parsed.data.category,
    parsed.data.subject,
    parsed.data.message,
    parsed.data.sourceForm || ''
  );
  if (recentContactHashes.has(hash)) {
    return res.status(409).json({
      error: 'This exact enquiry was already submitted moments ago. Please wait before submitting again.',
    });
  }

  return res.json({
    valid: true,
    sanitized: {
      name: parsed.data.name,
      email: parsed.data.email,
      category: parsed.data.category,
      subject: parsed.data.subject,
      message: parsed.data.message,
    },
  });
});

// ---- Contact Enquiry Email Delivery via Resend (Optional — never required for saving) ----
app.post('/api/contact/send', async (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit('contact-send', ip, 5, 10 * 60_000)) {
    return res.status(429).json({
      delivered: false,
      code: 'RATE_LIMITED',
      error: 'Too many email notification requests. Please wait a few minutes before trying again.',
    });
  }

  const parsed = contactSendSchema.safeParse(req.body);
  if (!parsed.success) {
    const fieldErrors = parsed.error.flatten().fieldErrors;
    const firstMsg =
      Object.values(fieldErrors).flat().find(Boolean) ||
      'Invalid enquiry details supplied.';
    return res.status(400).json({ delivered: false, code: 'VALIDATION_ERROR', error: firstMsg });
  }

  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return res.status(400).json({
      delivered: false,
      code: 'SPAM_REJECTED',
      error: 'Submission could not be processed.',
    });
  }

  pruneMap(sentEnquiryIds, 60 * 60_000);
  pruneMap(recentContactHashes, 2 * 60_000);

  if (sentEnquiryIds.has(parsed.data.enquiryId)) {
    return res.status(409).json({
      delivered: false,
      code: 'DUPLICATE_ENQUIRY',
      error: 'This enquiry has already been processed for email delivery.',
    });
  }

  const payloadHash = hashContactPayload(
    parsed.data.email,
    parsed.data.category,
    parsed.data.subject,
    parsed.data.message,
    parsed.data.sourceForm || ''
  );

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const emailFrom = process.env.EMAIL_FROM?.trim();

  if (!isEnvSet(resendApiKey) || !isEnvSet(emailFrom)) {
    return res.json({
      delivered: false,
      optional: true,
      code: 'EMAIL_NOTIFICATION_SKIPPED',
      enquiryId: parsed.data.enquiryId,
      savedToDatabase: true,
      message: 'Submission Received Successfully',
    });
  }

  const safeSubject = sanitizeHeaderValue(parsed.data.subject);
  const safeReplyTo = sanitizeHeaderValue(parsed.data.email);
  const emailSubject = `New PRIME ESPORT Contact Enquiry – ${safeSubject}`;
  const categoryLabel = CATEGORY_LABELS[parsed.data.category] || parsed.data.category;

  const submittedDate = parsed.data.submittedAtIso
    ? new Date(parsed.data.submittedAtIso)
    : new Date();
  const submittedAtDisplay = Number.isNaN(submittedDate.getTime())
    ? new Date().toISOString()
    : `${submittedDate.toUTCString()} (${submittedDate.toISOString()})`;

  const textBody = [
    'PRIME ESPORT — New Website Contact Enquiry',
    '==========================================',
    `Unique Enquiry ID: ${parsed.data.enquiryId}`,
    `Submission Date & Time: ${submittedAtDisplay}`,
    `Full Name: ${parsed.data.name}`,
    `Sender Email Address: ${parsed.data.email}`,
    `Enquiry Category: ${categoryLabel} (${parsed.data.category})`,
    `Subject: ${safeSubject}`,
    '',
    'Full Message:',
    '------------------------------------------',
    parsed.data.message,
    '------------------------------------------',
    '',
    `Reply directly to this email to respond to ${parsed.data.email}.`,
  ].join('\n');

  const htmlBody = `
    <div style="font-family:Arial,Helvetica,sans-serif;background:#050505;color:#FFFFFF;padding:24px;max-width:640px;margin:0 auto;border:1px solid #27272A;">
      <h2 style="margin:0 0 8px;color:#FF1E32;font-size:20px;letter-spacing:0.5px;">PRIME ESPORT</h2>
      <p style="margin:0 0 20px;color:#A1A1AA;font-size:13px;">New Contact Enquiry Received</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px;background:#111114;border:1px solid #27272A;">
        <tr>
          <td style="padding:10px 14px;color:#A1A1AA;border-bottom:1px solid #27272A;width:190px;">Unique Enquiry ID</td>
          <td style="padding:10px 14px;color:#FFFFFF;border-bottom:1px solid #27272A;font-family:monospace;">${escapeHtml(parsed.data.enquiryId)}</td>
        </tr>
        <tr>
          <td style="padding:10px 14px;color:#A1A1AA;border-bottom:1px solid #27272A;">Submission Date &amp; Time</td>
          <td style="padding:10px 14px;color:#FFFFFF;border-bottom:1px solid #27272A;">${escapeHtml(submittedAtDisplay)}</td>
        </tr>
        <tr>
          <td style="padding:10px 14px;color:#A1A1AA;border-bottom:1px solid #27272A;">Full Name</td>
          <td style="padding:10px 14px;color:#FFFFFF;border-bottom:1px solid #27272A;">${escapeHtml(parsed.data.name)}</td>
        </tr>
        <tr>
          <td style="padding:10px 14px;color:#A1A1AA;border-bottom:1px solid #27272A;">Sender Email Address</td>
          <td style="padding:10px 14px;color:#FFFFFF;border-bottom:1px solid #27272A;">${escapeHtml(parsed.data.email)}</td>
        </tr>
        <tr>
          <td style="padding:10px 14px;color:#A1A1AA;border-bottom:1px solid #27272A;">Enquiry Category</td>
          <td style="padding:10px 14px;color:#FFFFFF;border-bottom:1px solid #27272A;">${escapeHtml(categoryLabel)} (${escapeHtml(parsed.data.category)})</td>
        </tr>
        <tr>
          <td style="padding:10px 14px;color:#A1A1AA;">Subject</td>
          <td style="padding:10px 14px;color:#FFFFFF;font-weight:bold;">${escapeHtml(safeSubject)}</td>
        </tr>
      </table>
      <div style="margin-top:20px;padding:16px;background:#111114;border:1px solid #27272A;">
        <p style="margin:0 0 8px;color:#A1A1AA;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;">Full Message</p>
        <p style="margin:0;color:#FFFFFF;font-size:14px;line-height:1.6;white-space:pre-wrap;">${escapeHtml(parsed.data.message)}</p>
      </div>
      <p style="margin:20px 0 0;color:#A1A1AA;font-size:12px;">Reply directly to this email to reach ${escapeHtml(parsed.data.email)}.</p>
    </div>
  `;

  try {
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [OFFICIAL_BUSINESS_EMAIL],
        reply_to: safeReplyTo,
        subject: emailSubject,
        text: textBody,
        html: htmlBody,
      }),
    });

    const resendData = (await resendRes.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };

    if (!resendRes.ok || !resendData.id) {
      const providerMsg = resendData.message || `Email provider returned HTTP ${resendRes.status}.`;
      console.error('[contact-send] Resend error:', resendRes.status, providerMsg);
      return res.status(502).json({
        delivered: false,
        code: 'EMAIL_DELIVERY_FAILED',
        enquiryId: parsed.data.enquiryId,
        savedToDatabase: true,
        error: `Email delivery failed (${providerMsg}). Confirm EMAIL_FROM uses a verified domain in Resend and RESEND_API_KEY is valid. Your enquiry was saved in the database.`,
      });
    }

    sentEnquiryIds.set(parsed.data.enquiryId, Date.now());
    recentContactHashes.set(payloadHash, Date.now());

    return res.json({
      delivered: true,
      emailId: resendData.id,
      enquiryId: parsed.data.enquiryId,
      recipient: OFFICIAL_BUSINESS_EMAIL,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to reach email delivery service.';
    console.error('[contact-send] Network error:', message);
    return res.status(502).json({
      delivered: false,
      code: 'EMAIL_DELIVERY_FAILED',
      enquiryId: parsed.data.enquiryId,
      savedToDatabase: true,
      error: `Unable to reach the email delivery service right now. Your enquiry was saved in the database for review.`,
    });
  }
});

// ---- Gemini AI: Image Analysis (using free-tier gemini-helium) ----
app.post('/api/ai/analyze-image', async (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit('ai-image', ip, 15, 60_000)) {
    return res.status(429).json({ error: 'Rate limit reached. Please wait a moment before analyzing another image.' });
  }
  const parsed = analyzeImageSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid image payload. Supported formats: PNG, JPEG, WebP, GIF.' });
  }

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a technical visual analyst for PRIME ESPORT, a technology and digital innovation company with a dedicated esports division. Analyze uploaded images accurately, concisely, and objectively. Do not invent facts or credentials not visible in the image.',
      input: [
        {
          type: 'image',
          mime_type: parsed.data.mimeType,
          data: parsed.data.dataBase64,
        },
        {
          type: 'text',
          text: parsed.data.prompt,
        },
      ],
      store: false,
    });

    return res.json({
      analysis: interaction.output_text || 'No analysis text was returned.',
      model: 'gemini-helium',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Image analysis failed.';
    console.error('[AI analyze-image]', message);
    return res.status(502).json({ error: message });
  }
});

// ---- Gemini AI: High-Thinking Strategic Analysis (gemini-helium, thinking_level: high) ----
app.post('/api/ai/deep-think', async (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit('ai-think', ip, 10, 60_000)) {
    return res.status(429).json({ error: 'Rate limit reached. Please wait a moment before submitting another query.' });
  }
  const parsed = deepThinkSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please provide a question between 5 and 4000 characters.' });
  }

  try {
    const ai = getGeminiClient();
    const fullPrompt = parsed.data.context
      ? `Context:\n${parsed.data.context}\n\nQuestion:\n${parsed.data.prompt}`
      : parsed.data.prompt;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a senior systems architect and strategy advisor for PRIME ESPORT. Reason thoroughly and provide structured, practical, factual guidance. Never invent company achievements, partnerships, or statistics.',
      input: fullPrompt,
      generation_config: {
        thinking_level: 'high',
      },
      store: false,
    });

    const thoughtSummary = (interaction.steps || [])
      .filter((step) => step.type === 'thought')
      .map((step) => {
        const s = step as { summary?: Array<{ type: string; text?: string }> };
        return (s.summary || [])
          .filter((c) => c.type === 'text' && typeof c.text === 'string')
          .map((c) => c.text)
          .join('');
      })
      .filter(Boolean)
      .join('\n');

    return res.json({
      answer: interaction.output_text || 'No response text was returned.',
      thoughtSummary: thoughtSummary || null,
      model: 'gemini-helium',
      thinkingLevel: 'high',
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Strategic reasoning request failed.';
    console.error('[AI deep-think]', message);
    return res.status(502).json({ error: message });
  }
});

// ---- Gmail Workspace Proxy (Caller supplies OAuth access token via Bearer header) ----
function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 10 ? token : null;
}

app.get('/api/gmail/messages', async (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Gmail authorization required. Sign in with Google to connect Gmail.' });
  }

  try {
    const listRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=12', {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (listRes.status === 401) {
      return res.status(401).json({ error: 'Gmail session expired. Please reconnect with Google Sign-In.' });
    }
    if (!listRes.ok) {
      const errText = await listRes.text();
      return res.status(listRes.status).json({ error: `Gmail API returned ${listRes.status}: ${errText.slice(0, 200)}` });
    }

    const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
    const messageIds = (listData.messages || []).slice(0, 12);

    const details = await Promise.all(
      messageIds.map(async ({ id }) => {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!msgRes.ok) return null;
        const msg = (await msgRes.json()) as {
          id: string;
          snippet?: string;
          labelIds?: string[];
          payload?: { headers?: Array<{ name: string; value: string }> };
        };
        const headers = msg.payload?.headers || [];
        const getHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
        return {
          id: msg.id,
          from: getHeader('From'),
          subject: getHeader('Subject') || '(No subject)',
          date: getHeader('Date'),
          snippet: msg.snippet || '',
          unread: (msg.labelIds || []).includes('UNREAD'),
        };
      })
    );

    return res.json({ messages: details.filter(Boolean) });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to fetch Gmail messages.';
    return res.status(502).json({ error: message });
  }
});

app.post('/api/gmail/send', async (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit('gmail-send', ip, 10, 60_000)) {
    return res.status(429).json({ error: 'Too many outgoing email requests. Please wait a minute.' });
  }

  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Gmail authorization required. Sign in with Google to send email.' });
  }

  const parsed = sendEmailSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Please enter a valid recipient email, subject, and message body.' });
  }

  const safeTo = sanitizeHeaderValue(parsed.data.to);
  const safeSubject = sanitizeHeaderValue(parsed.data.subject);
  const rawMessage = [
    `To: ${safeTo}`,
    `Subject: ${safeSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    parsed.data.body,
  ].join('\r\n');

  try {
    const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: toBase64Url(rawMessage) }),
    });

    if (sendRes.status === 401) {
      return res.status(401).json({ error: 'Gmail session expired. Please reconnect with Google Sign-In.' });
    }
    if (!sendRes.ok) {
      const errText = await sendRes.text();
      return res.status(sendRes.status).json({ error: `Unable to send email: ${errText.slice(0, 200)}` });
    }

    const result = (await sendRes.json()) as { id: string; threadId?: string };
    return res.json({ sent: true, id: result.id, threadId: result.threadId });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to send email through Gmail.';
    return res.status(502).json({ error: message });
  }
});

// ---- SEO Routes: robots.txt & sitemap.xml ----
function resolveBaseUrl(req: Request): string {
  const configured = process.env.APP_URL;
  if (configured && configured.startsWith('http') && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

app.get('/robots.txt', (req: Request, res: Response) => {
  const baseUrl = resolveBaseUrl(req);
  res
    .type('text/plain')
    .send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /control-panel',
        'Disallow: /dashboard',
        'Disallow: /api/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
});

app.get('/sitemap.xml', (req: Request, res: Response) => {
  const baseUrl = resolveBaseUrl(req);
  const paths = [
    '/',
    '/about',
    '/technology',
    '/projects',
    '/services',
    '/esports',
    '/team',
    '/partners',
    '/news',
    '/contact',
    '/ai-lab',
    '/privacy-policy',
    '/terms-of-service',
    '/cookie-policy',
    '/account-deletion',
    '/esports-rules',
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths
    .map((p) => `  <url><loc>${baseUrl}${p}</loc></url>`)
    .join('\n')}\n</urlset>`;
  res.type('application/xml').send(xml);
});

// ---- PRIME COMMUNITY: Secure Image Attachment Upload & Anti-Flood Check ----
const COMMUNITY_UPLOAD_DIR = path.resolve(__dirname, 'uploads', 'community');
try {
  fs.mkdirSync(COMMUNITY_UPLOAD_DIR, { recursive: true });
} catch {
  // Handled on upload attempt if filesystem is read-only
}

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024; // 2 MB strict limit
const UPLOAD_FILENAME_REGEX = /^[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;

function detectImageType(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // GIF: GIF87a / GIF89a
  const gifSig = buffer.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

async function verifyCallerFirebaseToken(req: Request): Promise<{ uid: string; email: string } | null> {
  const idToken = extractBearerToken(req);
  if (!idToken) return null;
  const firebaseApiKey = readFirebaseWebApiKey();
  if (!firebaseApiKey) return null;
  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) return null;
    const data = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string }>;
    };
    const u = data.users?.[0];
    if (!u?.localId || !u.email) return null;
    return { uid: u.localId, email: u.email };
  } catch {
    return null;
  }
}

const communityUploadSchema = z.object({
  filename: z.string().min(1).max(160),
  dataBase64: z.string().min(16).max(3_200_000),
});

app.post('/api/community/upload', async (req: Request, res: Response) => {
  const caller = await verifyCallerFirebaseToken(req);
  if (!caller) {
    return res.status(401).json({ error: 'Sign in to upload community image attachments.' });
  }

  const ip = getClientIp(req);
  if (!checkRateLimit('community-upload', `${caller.uid}:${ip}`, 10, 10 * 60_000)) {
    return res.status(429).json({ error: 'Upload limit reached. Please wait a few minutes.' });
  }

  const parsed = communityUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid upload payload. Maximum image size is 2 MB.' });
  }

  const cleanBase64 = parsed.data.dataBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_ATTACHMENT_BYTES) {
    return res.status(400).json({ error: 'Attachment exceeds the 2 MB size limit.' });
  }

  const detected = detectImageType(buffer);
  if (!detected) {
    return res.status(400).json({ error: 'Only valid PNG, JPEG, WebP, or GIF images are allowed.' });
  }

  const storedName = `${crypto.randomUUID()}.${detected.ext}`;
  const resolvedPath = path.resolve(COMMUNITY_UPLOAD_DIR, storedName);
  if (!resolvedPath.startsWith(COMMUNITY_UPLOAD_DIR + path.sep)) {
    return res.status(400).json({ error: 'Invalid attachment destination.' });
  }

  try {
    fs.mkdirSync(COMMUNITY_UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(resolvedPath, buffer);
    const safeDisplayName = path.basename(parsed.data.filename).replace(/[^a-zA-Z0-9._ -]/g, '').slice(0, 120) || storedName;
    return res.status(201).json({
      url: `/api/community/uploads/${storedName}`,
      name: safeDisplayName,
      size: buffer.length,
      mimeType: detected.mime,
    });
  } catch (err: unknown) {
    console.error('[community-upload]', err instanceof Error ? err.message : 'Write failed');
    return res.status(500).json({ error: 'Unable to store attachment right now.' });
  }
});

app.get('/api/community/uploads/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  if (!UPLOAD_FILENAME_REGEX.test(filename)) {
    return res.status(400).json({ error: 'Invalid filename.' });
  }
  const resolvedPath = path.resolve(COMMUNITY_UPLOAD_DIR, filename);
  if (!resolvedPath.startsWith(COMMUNITY_UPLOAD_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Attachment not found.' });
  }
  const ext = path.extname(filename).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(resolvedPath);
});

// ---- Profile Avatar Secure Upload / Serve / Delete ----
const AVATAR_UPLOAD_DIR = path.resolve(__dirname, 'uploads', 'avatars');
try {
  fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });
} catch {
  // Handled on upload attempt if read-only
}

app.post('/api/avatar/upload', async (req: Request, res: Response) => {
  const caller = await verifyCallerFirebaseToken(req);
  if (!caller) {
    return res.status(401).json({ error: 'Sign in to upload a profile avatar.' });
  }

  const ip = getClientIp(req);
  if (!checkRateLimit('avatar-upload', `${caller.uid}:${ip}`, 12, 10 * 60_000)) {
    return res.status(429).json({ error: 'Avatar upload limit reached. Please wait a few minutes.' });
  }

  const parsed = communityUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid avatar payload. Maximum size is 2 MB.' });
  }

  const cleanBase64 = parsed.data.dataBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_ATTACHMENT_BYTES) {
    return res.status(400).json({ error: 'Avatar image exceeds the 2 MB size limit.' });
  }

  const detected = detectImageType(buffer);
  if (!detected) {
    return res.status(400).json({ error: 'Only valid PNG, JPEG, WebP, or GIF images are permitted.' });
  }

  const storedName = `${crypto.randomUUID()}.${detected.ext}`;
  const resolvedPath = path.resolve(AVATAR_UPLOAD_DIR, storedName);
  if (!resolvedPath.startsWith(AVATAR_UPLOAD_DIR + path.sep)) {
    return res.status(400).json({ error: 'Invalid avatar destination.' });
  }

  try {
    fs.mkdirSync(AVATAR_UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(resolvedPath, buffer);
    return res.status(201).json({
      url: `/api/avatar/uploads/${storedName}`,
      size: buffer.length,
      mimeType: detected.mime,
    });
  } catch (err: unknown) {
    console.error('[avatar-upload]', err instanceof Error ? err.message : 'Write failed');
    return res.status(500).json({ error: 'Unable to store avatar image right now.' });
  }
});

app.get('/api/avatar/uploads/:filename', (req: Request, res: Response) => {
  const filename = String(req.params.filename || '');
  if (!UPLOAD_FILENAME_REGEX.test(filename)) {
    return res.status(400).json({ error: 'Invalid avatar filename.' });
  }
  const resolvedPath = path.resolve(AVATAR_UPLOAD_DIR, filename);
  if (!resolvedPath.startsWith(AVATAR_UPLOAD_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Avatar not found.' });
  }
  const ext = path.extname(filename).toLowerCase();
  const mimeMap: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };
  res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(resolvedPath);
});

const recentChatMessages = new Map<string, { lastTextHash: string; lastAt: number }>();

const checkMessageSchema = z.object({
  content: z.string().trim().max(2000),
  channelId: z.string().min(1).max(64),
  slowModeSeconds: z.number().min(0).max(300).optional(),
  hasAttachment: z.boolean().optional(),
});

app.post('/api/community/check-message', async (req: Request, res: Response) => {
  const caller = await verifyCallerFirebaseToken(req);
  if (!caller) {
    return res.status(401).json({ allowed: false, error: 'Please sign in before posting.' });
  }

  const parsed = checkMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ allowed: false, error: 'Invalid message payload.' });
  }

  const { content, slowModeSeconds = 0, hasAttachment = false } = parsed.data;
  if (!content && !hasAttachment) {
    return res.status(400).json({ allowed: false, error: 'Message cannot be empty.' });
  }

  if (!checkRateLimit('community-msg', caller.uid, 10, 30_000)) {
    return res.status(429).json({
      allowed: false,
      error: 'You are sending messages too quickly. Please wait a few seconds.',
    });
  }

  const now = Date.now();
  const prev = recentChatMessages.get(caller.uid);
  const textHash = crypto.createHash('sha256').update(content.toLowerCase()).digest('hex');

  if (prev && slowModeSeconds > 0 && now - prev.lastAt < slowModeSeconds * 1000) {
    const remaining = Math.ceil((slowModeSeconds * 1000 - (now - prev.lastAt)) / 1000);
    return res.status(429).json({
      allowed: false,
      error: `Slow mode is active. Wait ${remaining}s before sending another message.`,
    });
  }

  // Block identical rapid spam repeats within 6 seconds
  if (content.length > 0 && prev && prev.lastTextHash === textHash && now - prev.lastAt < 6000) {
    return res.status(429).json({
      allowed: false,
      error: 'Duplicate message detected. Avoid spamming identical messages.',
    });
  }

  // Basic link-flood spam protection
  const urlMatches = content.match(/https?:\/\//gi) || [];
  if (urlMatches.length > 5) {
    return res.status(400).json({
      allowed: false,
      error: 'Message contains too many links (maximum 5 per message).',
    });
  }

  recentChatMessages.set(caller.uid, { lastTextHash: textHash, lastAt: now });
  return res.json({ allowed: true });
});

// ---- Explicit 404 for unknown API endpoints ----
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PRIME ESPORT server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
