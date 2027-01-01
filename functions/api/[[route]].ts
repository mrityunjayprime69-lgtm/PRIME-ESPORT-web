/**
 * PRIME ESPORT — Cloudflare Pages Functions API Router (/api/*)
 * Ready for Cloudflare Pages + D1 deployment.
 * Uses Web Crypto PBKDF2 password hashing, SHA-256 session tokens, HttpOnly Secure cookies,
 * parameterized D1 queries, RBAC enforcement, CSRF origin validation, and one-time Owner bootstrap.
 */

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
  SESSION_SECRET?: string;
  OWNER_EMAIL?: string;
  OWNER_SETUP_TOKEN?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  APP_URL?: string;
}

interface Context {
  request: Request;
  env: Env;
}

const SESSION_COOKIE = 'prime_session';

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPassword(password: string, saltHex?: string): Promise<string> {
  const saltBytes = saltHex
    ? new Uint8Array(saltHex.match(/.{1,2}/g)!.map((h) => parseInt(h, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const saltStr = Array.from(saltBytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  const hashStr = Array.from(new Uint8Array(derived)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `pbkdf2$${saltStr}$${hashStr}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const candidate = await hashPassword(password, parts[1]);
  return candidate === stored;
}

function getCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get('Cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

function verifySameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true; // non-browser clients
  const url = new URL(request.url);
  return origin === `${url.protocol}//${url.host}`;
}

async function getSessionUser(request: Request, env: Env) {
  const rawToken = getCookie(request, SESSION_COOKIE);
  if (!rawToken) return null;
  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.display_name, u.locale, u.email_verified
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > datetime('now')`
  )
    .bind(tokenHash)
    .first<{ id: string; email: string; display_name: string; locale: string; email_verified: number }>();
  if (!row) return null;
  const rolesRes = await env.DB.prepare(`SELECT role_id FROM user_roles WHERE user_id = ?`)
    .bind(row.id)
    .all<{ role_id: string }>();
  return { ...row, roles: rolesRes.results.map((r) => r.role_id) };
}

function hasRole(user: { roles: string[] } | null, allowed: string[]): boolean {
  return Boolean(user && user.roles.some((r) => allowed.includes(r)));
}

export async function onRequest(context: Context): Promise<Response> {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !verifySameOrigin(request)) {
    return json({ error: 'Cross-origin request rejected.' }, 403);
  }

  try {
    // Public config readiness
    if (path === '/api/health' && method === 'GET') {
      return json({ status: 'ok', runtime: 'cloudflare-pages-functions' });
    }

    // One-time Owner Bootstrap (requires OWNER_EMAIL + OWNER_SETUP_TOKEN env secrets)
    if (path === '/api/auth/bootstrap-owner' && method === 'POST') {
      if (!env.OWNER_EMAIL || !env.OWNER_SETUP_TOKEN) {
        return json({ error: 'Owner bootstrap secrets are not configured.' }, 501);
      }
      const existingOwner = await env.DB.prepare(`SELECT user_id FROM user_roles WHERE role_id = 'owner' LIMIT 1`).first();
      if (existingOwner) {
        return json({ error: 'Owner account has already been initialized.' }, 409);
      }
      const body = (await request.json()) as { email?: string; setupToken?: string; password?: string; displayName?: string };
      if (body.email?.toLowerCase() !== env.OWNER_EMAIL.toLowerCase() || body.setupToken !== env.OWNER_SETUP_TOKEN) {
        return json({ error: 'Invalid bootstrap credentials.' }, 403);
      }
      if (!body.password || body.password.length < 12) {
        return json({ error: 'Owner password must be at least 12 characters.' }, 400);
      }
      const userId = crypto.randomUUID();
      const pwHash = await hashPassword(body.password);
      await env.DB.prepare(
        `INSERT INTO users (id, email, password_hash, display_name, email_verified) VALUES (?, ?, ?, ?, 1)`
      )
        .bind(userId, body.email.toLowerCase(), pwHash, (body.displayName || 'Owner').slice(0, 80))
        .run();
      await env.DB.prepare(`INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, 'owner', 'bootstrap')`)
        .bind(userId)
        .run();
      await env.DB.prepare(
        `INSERT INTO audit_logs (id, actor_uid, actor_email, action, resource_type, resource_id, summary)
         VALUES (?, ?, ?, 'bootstrap_owner', 'users', ?, 'Initialized primary Owner account')`
      )
        .bind(crypto.randomUUID(), userId, body.email.toLowerCase(), userId)
        .run();
      return json({ initialized: true }, 201);
    }

    // Email/Password Registration
    if (path === '/api/auth/register' && method === 'POST') {
      const body = (await request.json()) as { email?: string; password?: string; displayName?: string };
      const email = (body.email || '').trim().toLowerCase();
      if (!email.includes('@') || !body.password || body.password.length < 10) {
        return json({ error: 'Valid email and password (min 10 characters) are required.' }, 400);
      }
      const exists = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`).bind(email).first();
      if (exists) return json({ error: 'An account with this email already exists.' }, 409);
      const userId = crypto.randomUUID();
      const pwHash = await hashPassword(body.password);
      await env.DB.prepare(
        `INSERT INTO users (id, email, password_hash, display_name, email_verified) VALUES (?, ?, ?, ?, 0)`
      )
        .bind(userId, email, pwHash, (body.displayName || email.split('@')[0]).slice(0, 80))
        .run();
      await env.DB.prepare(`INSERT INTO user_roles (user_id, role_id) VALUES (?, 'user')`).bind(userId).run();
      return json({ registered: true, userId }, 201);
    }

    // Email/Password Login with HttpOnly Secure SameSite Cookie
    if (path === '/api/auth/login' && method === 'POST') {
      const body = (await request.json()) as { email?: string; password?: string };
      const email = (body.email || '').trim().toLowerCase();
      const user = await env.DB.prepare(
        `SELECT id, email, password_hash, display_name FROM users WHERE email = ?`
      )
        .bind(email)
        .first<{ id: string; email: string; password_hash: string | null; display_name: string }>();
      if (!user || !user.password_hash || !(await verifyPassword(body.password || '', user.password_hash))) {
        return json({ error: 'Invalid email or password.' }, 401);
      }
      const rawToken = crypto.randomUUID() + crypto.randomUUID().replace(/-/g, '');
      const tokenHash = await sha256Hex(rawToken);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      await env.DB.prepare(
        `INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`
      )
        .bind(crypto.randomUUID(), user.id, tokenHash, expiresAt)
        .run();
      return json(
        { user: { id: user.id, email: user.email, displayName: user.display_name } },
        200,
        {
          'Set-Cookie': `${SESSION_COOKIE}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`,
        }
      );
    }

    if (path === '/api/auth/logout' && method === 'POST') {
      const rawToken = getCookie(request, SESSION_COOKIE);
      if (rawToken) {
        const tokenHash = await sha256Hex(rawToken);
        await env.DB.prepare(`UPDATE sessions SET revoked_at = datetime('now') WHERE token_hash = ?`).bind(tokenHash).run();
      }
      return json({ loggedOut: true }, 200, {
        'Set-Cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
      });
    }

    // OAuth configuration gates (never pretend unconfigured providers work)
    if (path === '/api/auth/google' || path === '/api/auth/google/callback') {
      if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
        return json({ error: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured in Cloudflare secrets.' }, 501);
      }
      return json({ error: 'Complete callback URI allowlist in Google Cloud Console before enabling redirect flow.' }, 501);
    }

    // Public CMS Endpoints (strictly published/verified only)
    if (path === '/api/projects' && method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT id, title, slug, summary, description, category, image_url, external_url, created_at FROM projects WHERE status = 'published' ORDER BY created_at DESC LIMIT 50`
      ).all();
      return json({ projects: results });
    }
    if (path === '/api/services' && method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT id, title, slug, summary, description, category, sort_order FROM services WHERE status = 'published' ORDER BY sort_order ASC LIMIT 50`
      ).all();
      return json({ services: results });
    }
    if (path === '/api/news' && method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT id, title, slug, summary, content, category, image_url, published_at FROM news_posts WHERE status = 'published' ORDER BY published_at DESC LIMIT 50`
      ).all();
      return json({ news: results });
    }
    if (path === '/api/partners' && method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT id, name, description, logo_url, website_url FROM partners WHERE status = 'published' AND verified = 1 ORDER BY sort_order ASC LIMIT 50`
      ).all();
      return json({ partners: results });
    }
    if (path === '/api/esports/tournaments' && method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT id, title, game_title, description, rules, eligibility, registration_open_date, registration_close_date, status FROM tournaments WHERE status != 'draft' ORDER BY created_at DESC LIMIT 50`
      ).all();
      return json({ tournaments: results });
    }
    if (path === '/api/esports/teams' && method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT id, name, game_category, description, logo_url, manager_name, status FROM esports_teams WHERE status = 'active' ORDER BY name ASC LIMIT 50`
      ).all();
      return json({ teams: results });
    }
    if (path === '/api/esports/competitions' && method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT id, title, game_title, description, format, rules, standings_note, status FROM competitions WHERE status != 'draft' ORDER BY created_at DESC LIMIT 50`
      ).all();
      return json({ competitions: results });
    }

    // Public Contact Submission (saves to D1 + sends via Resend when configured)
    if (path === '/api/contact' && method === 'POST') {
      const body = (await request.json()) as Record<string, string>;
      if (body.website && body.website.trim().length > 0) {
        return json({ error: 'Submission could not be processed.' }, 400);
      }
      const name = (body.name || '').trim().slice(0, 100);
      const email = (body.email || '').trim().slice(0, 200);
      const category = (body.category || 'general').trim().slice(0, 40);
      const subject = (body.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 160);
      const message = (body.message || '').trim().slice(0, 4000);
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !subject || message.length < 5) {
        return json({ error: 'All contact fields are required.' }, 400);
      }
      const enquiryId = crypto.randomUUID();
      const submittedAtIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO contact_messages (id, name, email, category, subject, message, status) VALUES (?, ?, ?, ?, ?, ?, 'new')`
      )
        .bind(enquiryId, name, email, category, subject, message)
        .run();

      const resendConfigured = Boolean(
        env.RESEND_API_KEY &&
          !env.RESEND_API_KEY.startsWith('YOUR_') &&
          env.EMAIL_FROM &&
          !env.EMAIL_FROM.includes('your-verified-domain.com')
      );

      if (!resendConfigured) {
        return json(
          {
            ok: true,
            saved: true,
            submitted: true,
            enquiryId,
            referenceId: enquiryId,
            delivered: false,
            message: 'Submission Received Successfully',
          },
          201
        );
      }

      const textBody = [
        'PRIME ESPORT — New Website Contact Enquiry',
        `Unique Enquiry ID: ${enquiryId}`,
        `Submission Date & Time: ${submittedAtIso}`,
        `Full Name: ${name}`,
        `Sender Email Address: ${email}`,
        `Enquiry Category: ${category}`,
        `Subject: ${subject}`,
        '',
        message,
      ].join('\n');

      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: ['primeesportbusiness@gmail.com'],
          reply_to: email.replace(/[\r\n]+/g, ' ').trim(),
          subject: `New PRIME ESPORT Contact Enquiry – ${subject}`,
          text: textBody,
        }),
      });

      if (!resendRes.ok) {
        return json(
          {
            submitted: true,
            enquiryId,
            delivered: false,
            error: `Enquiry saved, but email delivery failed (HTTP ${resendRes.status}).`,
          },
          502
        );
      }

      return json({ submitted: true, enquiryId, delivered: true }, 201);
    }

    // Protected Admin Audit Log Read (RBAC verified on server)
    if (path === '/api/admin/audit-logs' && method === 'GET') {
      const user = await getSessionUser(request, env);
      if (!hasRole(user, ['owner', 'admin'])) return json({ error: 'Forbidden' }, 403);
      const { results } = await env.DB.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100`).all();
      return json({ auditLogs: results });
    }

    return json({ error: 'Route not found.' }, 404);
  } catch (err) {
    console.error('Worker API error:', err);
    return json({ error: 'Internal server error.' }, 500);
  }
}
