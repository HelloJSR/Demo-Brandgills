# BrandGills — AI Powered Marketing Platform

Monorepo (npm workspaces): `apps/web` (Next.js) + `apps/api` (NestJS) + `packages/shared` + `supabase/migrations`.

## Phase 1 — Login & Signup (this phase)

What's implemented:
- Centralized auth (Supabase Auth) with one `profiles` table and a single `account_type` enum
  (`creator`, `brand`, `agency`, `sales`, `admin`) — no separate auth systems per role.
- Signup with role-specific dynamic fields (Creator / Brand / Agency / Agent-Sales), matching the prototype.
- Email OTP verification (6-digit code), forgot/reset password, login, role-based redirect after auth.
- Account status lifecycle enforced **in the database**, not just the app: `pending_verification` →
  (`pending_approval` for Brand/Agency, or `active` for everyone else) → admin can `approve` / `reject` /
  `suspend` / `reactivate` / `deactivate`.
- RBAC enforced at three layers: Next.js middleware (route redirects), page-level server checks
  (`requireRole`), and Postgres Row-Level Security (a Brand can never read another user's profile row,
  regardless of what the frontend does). A Creator manually visiting `/brand/dashboard` is redirected to
  their own dashboard, not shown Brand data.
- A minimal NestJS API (`apps/api`) with a Supabase-JWT auth guard, a `Roles` guard, `GET /users/me`, and
  admin endpoints to list/approve/reject/suspend/reactivate/deactivate users, each writing an audit log row.

What's intentionally stubbed for now:
- **Mobile OTP** is captured at signup but not yet verified — the proposal asks for both email and mobile
  OTP, but that needs an SMS vendor (MSG91/Twilio/etc.) decided first. Email OTP is the enforced
  verification gate today; wiring in mobile OTP is a small addition once a vendor is chosen.
- **Admin approval UI** doesn't exist yet (that's Phase 4) — the API endpoints below are real and usable
  today via curl/Postman/etc.
- Role-specific dashboards are placeholders confirming the auth+RBAC plumbing works; the real dashboards
  are Phases 2–4.

## Setup

### 1. Create a Supabase project
Create a project at [supabase.com](https://supabase.com) (per `BrandGills_API_and_Account_Requirements.docx`,
production projects should be owned by BrandGills, with JSR Vertex granted Admin/Developer access).

### 2. Run the migration
In the Supabase SQL Editor, run `supabase/migrations/0001_profiles_and_rbac.sql`.

### 3. Connect Resend as custom SMTP, then set the OTP email template
Supabase's built-in mailer only sends its stock magic-link template — editing it to show a 6-digit code
requires a custom SMTP provider connected first. Using [Resend](https://resend.com):
1. Create a Resend account, verify a sending domain (Domains → Add Domain → add the SPF/DKIM/DMARC DNS
   records it gives you at your registrar — required for inbox deliverability, not optional).
2. Create an API key (Resend → API Keys).
3. In Supabase: Authentication → Sign In / Providers → SMTP Settings (or Auth Settings → SMTP) → enable
   custom SMTP:
   - Host: `smtp.resend.com`
   - Port: `465` (SSL) or `587` (STARTTLS)
   - Username: `resend`
   - Password: your Resend API key
   - Sender email: an address `@` your verified domain (e.g. `no-reply@brandgills.com`)
4. Save. Once custom SMTP is connected, Authentication → Email Templates → "Confirm signup" → **Source**
   becomes editable. Replace the body with something that shows `{{ .Token }}`, e.g.:
   ```html
   <h2>Confirm your email address</h2>
   <p>Use this verification code to finish creating your BrandGills account:</p>
   <h1 style="letter-spacing: 6px; font-size: 32px; font-family: monospace;">{{ .Token }}</h1>
   <p>This code expires shortly. If you didn't request this, you can safely ignore this email.</p>
   ```

### 5. Environment variables
Copy `.env.example` to `.env` at the repo root and fill in:
- `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Project Settings → API.
- `SUPABASE_SERVICE_ROLE_KEY` — same page. **Server-only, never expose to the browser.**

`apps/web` also reads `.env` at the repo root automatically via Next.js only if it's copied/symlinked into
`apps/web/.env.local` — simplest is to copy `.env` to `apps/web/.env.local` as well (`apps/api` already
reads the root `.env` directly via `ConfigModule`).

### 6. Install & run
```bash
npm install
npm run dev:web   # http://localhost:3000
npm run dev:api   # http://localhost:4000
```

### 7. Bootstrap the first admin account
There's no public admin signup (by design — matches the prototype). Register a normal account, then in the
Supabase SQL Editor:
```sql
update public.profiles set account_type = 'admin', status = 'active' where id = '<user-uuid>';
```

## Admin API (Phase 1)
All under `/admin/users`, require a Bearer token for an active admin account:
- `GET /admin/users?status=pending_approval` — list users, optionally filtered by status.
- `POST /admin/users/:id/approve` | `/reject` | `/suspend` | `/reactivate` | `/deactivate`
