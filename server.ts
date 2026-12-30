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
  technology: 'Technology & R&D',
  projects: 'Projects',
  services: 'Digital Services',
  esports: 'Esports Division',
  partnership: 'Partnership Proposal',
  support: 'Support',
};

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

function readFirebaseWebApiKey(): string | null {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { apiKey?: string };
    return typeof raw.apiKey === 'string' && raw.apiKey.length > 10 ? raw.apiKey : null;
  } catch {
    return null;
  }
}

function hashContactPayload(email: string, category: string, subject: string, message: string): string {
  return crypto
    .createHash('sha256')
    .update(`${email.toLowerCase().trim()}|${category}|${subject.trim()}|${message.trim()}`)
    .digest('hex');
}

// In-memory duplicate-submission guards (pruned automatically)
const recentContactHashes = new Map<string, number>();
const sentEnquiryIds = new Map<string, number>();

function pruneMap(map: Map<string, number>, maxAgeMs: number): void {
  const cutoff = Date.now() - maxAgeMs;
  for (const [k, ts] of map.entries()) {
    if (ts < cutoff) map.delete(k);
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
  category: z.enum(['general', 'technology', 'projects', 'services', 'esports', 'partnership', 'support']),
  subject: z.string().trim().min(1, 'Subject is required.').max(160),
  message: z.string().trim().min(5, 'Message must be at least 5 characters.').max(4000),
  website: z.string().max(200).optional(), // Honeypot field — must remain empty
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
    parsed.data.message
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

// ---- Contact Enquiry Email Delivery via Resend (to primeesportbusiness@gmail.com) ----
app.post('/api/contact/send', async (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit('contact-send', ip, 5, 10 * 60_000)) {
    return res.status(429).json({
      delivered: false,
      code: 'RATE_LIMITED',
      error: 'Too many contact email requests. Please wait a few minutes before trying again.',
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
    parsed.data.message
  );
  if (recentContactHashes.has(payloadHash)) {
    return res.status(409).json({
      delivered: false,
      code: 'DUPLICATE_SUBMISSION',
      error: 'A duplicate enquiry was already processed moments ago.',
    });
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const emailFrom = process.env.EMAIL_FROM?.trim();

  if (!isEnvSet(resendApiKey) || !isEnvSet(emailFrom)) {
    return res.status(503).json({
      delivered: false,
      code: 'EMAIL_PROVIDER_NOT_CONFIGURED',
      enquiryId: parsed.data.enquiryId,
      savedToDatabase: true,
      error:
        'Email delivery is not yet configured on the server (missing valid RESEND_API_KEY or verified EMAIL_FROM). Your enquiry has been saved to the database for review inside the Admin Dashboard.',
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
