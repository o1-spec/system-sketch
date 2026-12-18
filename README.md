# System Sketch

A general-purpose whiteboard with **Guided View** walkthroughs, built with Next.js App Router, TypeScript, Tailwind CSS, Motion for React, PostgreSQL (`pg`), and app-owned JWT authentication (`jose` + `bcryptjs`) stored exclusively in HttpOnly cookies.

## Local Development

```bash
npm install
npm run dev
```

Guest boards, Guided View authoring, local autosave, browser snapshot links (`/view`), and `.systemsketch` file import/export work out of the box without any external credentials.

## Accounts, Cloud Boards & Publishing Setup

### 1. Environment Variables

Copy `.env.example` to `.env.local` and set:

- `DATABASE_URL` — PostgreSQL connection string (can point to your existing Supabase-hosted PostgreSQL database or any PostgreSQL instance; kept strictly server-side).
- `AUTH_JWT_SECRET` — server-only signing secret for HS256 session JWTs (minimum 32 random characters, e.g. `openssl rand -base64 32`).
- `NEXT_PUBLIC_SITE_URL` — optional canonical app origin for same-origin CSRF checks (e.g. `http://localhost:3005` locally or `https://your-domain.com` in production).

### 2. Database Migration

Apply `supabase/migrations/20261219000001_app_owned_auth.sql` against your PostgreSQL database (`psql "$DATABASE_URL" -f supabase/migrations/20261219000001_app_owned_auth.sql` or via your SQL editor).

This creates:
- `public.app_users` — email, bcrypt password hash, and display name.
- `public.auth_sessions` — server-side session records supporting explicit sign-out revocation and revoking older sessions on password change.
- `public.boards` — private author drafts with optimistic concurrency (`revision`), idempotent local import (`source_local_id`), and publication pointers (`public_slug`, `published_revision`).
- `public.published_boards` — read-only public snapshots served at `/p/[slug]` without authentication.

### 3. Migrating Pre-Existing Supabase Auth Accounts (If Any)

If an existing production database already has users in `auth.users` who own rows in `public.boards`, migrate their `id` and `email` into `public.app_users` before re-pointing the foreign key, and have those users set a new password (Supabase Auth password hashes in `auth.users` are managed separately). On a fresh database, the migration runs directly.

## Scripts

```bash
npm run dev      # Start development server
npm run lint     # Run ESLint
npx tsc --noEmit # Type-check TypeScript
npm run build    # Production build
```
