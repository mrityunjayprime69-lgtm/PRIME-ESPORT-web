# PRIME ESPORT — Official Company Platform

PRIME ESPORT is a technology and digital innovation company focused on software development, artificial intelligence, automation, digital products, and research & development — with a dedicated Esports Division covering **Gaming Tournaments**, **Gaming Teams**, and **Esports Competitions**.

- **Official Business Email:** `primeesportbusiness@gmail.com`
- **Official Discord:** `https://discord.gg/VVCjeqga2N`

---

## Architecture Overview

This repository provides two aligned runtime layers:

1. **Live AI Studio Full-Stack App (Active Runtime)**
   - React 19 + TypeScript + Vite + Tailwind CSS v4
   - Express server (`server.ts`) hosting Vite middleware, server-side Gemini AI endpoints (`/api/ai/analyze-image`, `/api/ai/deep-think` using `gemini-helium`), Gmail Workspace proxy (`/api/gmail/messages`, `/api/gmail/send`), server-side contact validation/rate limiting, and dynamic `/robots.txt` & `/sitemap.xml`.
   - Firebase Authentication (Google Sign-In + Gmail OAuth access token kept strictly in memory) and Enterprise Cloud Firestore with hardened RBAC security rules (`firestore.rules`).

2. **Cloudflare Pages + D1 Deployment Package (Included for Production Hosting)**
   - `wrangler.jsonc` — Cloudflare Pages & D1 binding config
   - `migrations/0001_initial_schema.sql` — All 26 SQLite/D1 tables with foreign keys, constraints, and indexes
   - `functions/api/[[route]].ts` — Cloudflare Pages Functions API using parameterized D1 queries, Web Crypto PBKDF2 password hashing, `HttpOnly; Secure; SameSite=Lax` cookies, CSRF Origin checking, and one-time Owner bootstrap (`OWNER_EMAIL` + `OWNER_SETUP_TOKEN`).
   - `.dev.vars.example` — Secret placeholders

> **Note on Hosting Compatibility:** Cloud SQL Developer Edition was unavailable in the sandbox region (`asia-east1`), so the live AI Studio app runs on Firebase Firestore + Auth while the complete relational SQLite/D1 schema and Pages Functions API are packaged for Cloudflare Pages deployment.

---

## Key Routes

- Public: `/`, `/about`, `/technology`, `/projects`, `/projects/:slug`, `/services`, `/esports`, `/team`, `/partners`, `/news`, `/news/:slug`, `/contact`, `/ai-lab`
- Account: `/auth`, `/dashboard`
- Management: `/admin` (integrated layout), `/control-panel` (dedicated standalone protected layout)
- Policy Drafts (Owner review required before final publication): `/privacy-policy`, `/terms-of-service`, `/cookie-policy`, `/account-deletion`, `/esports-rules`

---

## Environment Variables & Secrets

| Variable | Purpose | Required For |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server-side Gemini AI (`gemini-helium`) | AI Innovation Lab |
| `APP_URL` | Canonical production URL for SEO & OAuth callbacks | Sitemap / OAuth |
| `SESSION_SECRET` | Random session secret (64+ chars) | Cloudflare D1 sessions |
| `OWNER_EMAIL` | Authorized Owner email for first-time bootstrap | Cloudflare bootstrap |
| `OWNER_SETUP_TOKEN` | One-time token protecting bootstrap endpoint | Cloudflare bootstrap |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Standalone Google OAuth | Cloudflare redirect OAuth |
| `RESEND_API_KEY` / `EMAIL_FROM` | Automated transactional email | Email notifications |

Never commit real secrets. Copy `.env.example` or `.dev.vars.example` locally.

---

## 12-Step Cloudflare Pages + GitHub + D1 Deployment Guide

1. **Create a GitHub repository** (private recommended during setup).
2. **Push the source code** from this workspace to the repository (`main` branch).
3. **Create a Cloudflare Pages project** in the Cloudflare Dashboard (`Workers & Pages > Create > Pages`).
4. **Connect your GitHub repository** and authorize access.
5. **Configure the build command:** `npm run build`
6. **Configure the output directory:** `dist`
7. **Create the D1 database:**
   ```bash
   npx wrangler d1 create prime-esport-db
   ```
   Copy the returned `database_id` into `wrangler.jsonc`.
8. **Apply the initial schema migration:**
   ```bash
   npx wrangler d1 migrations apply prime-esport-db --remote
   ```
9. **Bind D1 to Pages Functions:** In Cloudflare Pages > Settings > Bindings, add a D1 binding named `DB` pointing to `prime-esport-db`.
10. **Configure secrets & variables** in Cloudflare Pages > Settings > Variables and Secrets (`SESSION_SECRET`, `OWNER_EMAIL`, `OWNER_SETUP_TOKEN`, plus optional OAuth/Resend credentials).
11. **Deploy** via Git push or `npx wrangler pages deploy dist`.
12. **Verify production:** Check `/api/health`, initialize the Owner account once via `/api/auth/bootstrap-owner`, then rotate/remove `OWNER_SETUP_TOKEN`.

---

## Testing & Verification Status

### Successfully Implemented & Ready for Live Use
- Original geometric `P` SVG emblem, wordmark, and favicon.
- Responsive dark cyber-tech UI (`#050505` / `#0B0B0D` / `#111114` / `#FF1E32`) with mobile drawer, no horizontal overflow, and zero invented achievements, reviews, or fake partner logos.
- Partners section automatically hides on the homepage when zero verified & published partners exist.
- 11-language selector (English, Hindi, Bengali, Spanish, French, German, Portuguese, Russian, Japanese, Chinese, Arabic with live RTL switching) + admin translation overrides.
- Firebase Google Sign-In, Gmail in-memory OAuth token proxy (read inbox & confirm-before-send), hardened Firestore RBAC rules deployed.
- Full User Dashboard (`/dashboard`), Admin Dashboard (`/admin`), and standalone Control Panel (`/control-panel`) backed by live Firestore data and immutable audit logs.
- Server-side AI Lab (`/ai-lab`) using `gemini-helium` for image analysis and high-thinking reasoning (`thinking_level: "high"`).
- Cloudflare Pages + 26-table D1 migration + Pages Functions API package.

### Implemented — Awaiting External Credentials / Console Actions
- **Public Google Sign-In Production Publishing:** Code now separates public Google Sign-In (basic identity scopes only: `openid`, `email`, `profile`) from optional staff-only Gmail authorization (`gmail.readonly`, `gmail.send`). However, publishing the OAuth consent screen and allowlisting domains **must** be done manually in Google Cloud Console and Firebase Console (see checklist below).
- **Standalone Google OAuth Redirect Flow (Cloudflare):** Requires `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`.
- **Automated Transactional Emails:** Requires `RESEND_API_KEY` & verified `EMAIL_FROM` domain.
- **Paid Gemini Models (`gemini-4-neon`, `gemini-4-carbon`):** Paid API key setup was declined; server uses free-tier `gemini-helium` instead.

### Not Yet Executed Against Live Production
- Publishing Google Cloud OAuth Consent Screen from **Testing** to **In production** (and/or completing Google Restricted Scope Verification if keeping Gmail scopes on the same OAuth app).
- Adding your live Cloudflare Pages/custom production domain to Firebase Authorized domains and Google OAuth Authorized JavaScript origins.
- Cloudflare D1 remote migration execution (`wrangler d1 migrations apply --remote`).
- End-to-end automated browser QA across every physical mobile viewport (including Android Chrome redirect round-trip against a published production OAuth consent screen).
- Legal counsel review of the editable policy drafts before formal publication.

---

## Public Google Sign-In Production Checklist (Manual Console Steps)

Code cannot change Google Cloud Console publishing status or domain allowlists. Complete these exact steps for project **`basic-cocoa-w4cnq`** (Project Number: **`333309246191`**):

1. **Google Cloud Console — OAuth Consent Screen (`basic-cocoa-w4cnq`)**
   - Go to **APIs & Services > OAuth consent screen** (or **Google Auth Platform > Audience / Branding**).
   - Confirm **User type** is **External**.
   - Switch **Publishing status** from **Testing** to **In production**. (Testing Mode restricts login strictly to manually added Test Users and triggers `403 access_denied` for everyone else.)
   - Configure **App branding**: App name (`PRIME ESPORT`), user support email (`primeesportbusiness@gmail.com`), developer contact email, app logo, **Homepage URL**, **Privacy Policy URL** (`/privacy-policy`), and **Terms of Service URL** (`/terms-of-service`).
   - **Important Scope Guidance:** Public Sign-In now requests **only** non-sensitive scopes (`openid`, `email`, `profile`). If `https://www.googleapis.com/auth/gmail.readonly` and `https://www.googleapis.com/auth/gmail.send` remain configured on the same OAuth consent screen, Google classifies them as **Restricted Scopes** — triggering Google OAuth verification (and potentially a security assessment) if exposed publicly. To avoid blocking ordinary users:
     - For public users, never request Gmail scopes (already fixed in `src/lib/firebase.ts`).
     - For staff Gmail Workspace access, either complete Google Restricted Scope Verification for those two scopes or isolate Gmail API access to a separate internal/admin-only Google Cloud OAuth project.

2. **Google Cloud Console — OAuth 2.0 Client (`333309246191-lk4g81at24ll62ad1k5drrfpd9f1nac8.apps.googleusercontent.com`)**
   - Confirm client type is **Web application**.
   - Under **Authorized JavaScript origins**, ensure you include:
     - `https://basic-cocoa-w4cnq.firebaseapp.com`
     - Your actual deployed website origin (exact Cloudflare Pages or custom `https://` domain)
     - Preview/dev origins only if testing inside AI Studio preview
   - Under **Authorized redirect URIs**, ensure you include:
     - `https://basic-cocoa-w4cnq.firebaseapp.com/__/auth/handler`
     - If later enabling the standalone Cloudflare OAuth redirect route instead of Firebase Auth, also add `<YOUR_PRODUCTION_ORIGIN>/api/auth/google/callback` (replace with your real deployed domain).

3. **Firebase Console (`basic-cocoa-w4cnq`)**
   - Go to **Authentication > Sign-in method** and verify **Google** is **Enabled**.
   - Go to **Authentication > Settings > Authorized domains** and verify:
     - `basic-cocoa-w4cnq.firebaseapp.com`
     - Your actual deployed Cloudflare Pages / custom domain (e.g., `your-project.pages.dev` or your custom domain)
     - Any preview hostname you actively test on

4. **Firestore Config Note (`firebase-applet-config.json`)**
   - `firebase-applet-config.json` contains the valid Firebase Auth & Web App configuration (`projectId`, `appId`, `apiKey`, `authDomain`, `oAuthClientId`). It currently omits `firestoreDatabaseId`, which `src/lib/firebase.ts` handles via explicit fallback (`ai-studio-ad8fc08f-51e4-4611-bc86-d55772828a4d`).

