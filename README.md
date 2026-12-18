# System Sketch

A general-purpose whiteboard with **Guided View** walkthroughs, built with Next.js App Router, TypeScript, Tailwind CSS, Motion for React, and Supabase (Auth + PostgreSQL).

## Local Development

```bash
npm install
npm run dev
```

Guest boards, Guided View authoring, local autosave, browser snapshot links (`/view`), and `.systemsketch` file import/export work out of the box without any external credentials.

## Cloud Accounts, Sync & Publishing Setup (Supabase)

### 1. Environment Variables

Copy `.env.example` to `.env.local` and set:

- `NEXT_PUBLIC_SUPABASE_URL` — your Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — your Supabase anon/publishable key
- `NEXT_PUBLIC_SITE_URL` — canonical app origin used in confirmation & password-reset links (e.g. `http://localhost:3005` locally or `https://your-domain.com` in production)

### 2. Database Migration

Apply the migration in `supabase/migrations/20261218000001_init_system_sketch.sql` using either the Supabase CLI (`supabase db push`) or the Supabase SQL Editor.

This creates:
- `public.boards` — owner-only private drafts with optimistic concurrency (`revision`), idempotent local import (`source_local_id`), and publication pointers (`public_slug`, `published_revision`).
- `public.published_boards` — public read-only snapshots readable by signed-out visitors.
- Strict Row-Level Security (RLS) policies on both tables.
- Atomic SQL functions: `save_board_draft`, `publish_board_snapshot`, and `unpublish_board_snapshot`.

### 3. Supabase Auth Configuration (Local & Production)

In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL**: `http://localhost:3005` (local) or `https://your-domain.com` (production)
- **Redirect URLs**: add:
  - `http://localhost:3005/auth/callback`
  - `http://localhost:3005/auth/reset-password`
  - `https://your-domain.com/auth/callback`
  - `https://your-domain.com/auth/reset-password`

In **Authentication → Providers → Email**:
- Enable **Email** provider.
- Toggle **Confirm email** on or off as desired (when enabled, Sign Up displays a **Check your email** screen with resend support and resumes any pending guest publish after confirmation).

## Scripts

```bash
npm run dev      # Start development server
npm run lint     # Run ESLint
npx tsc --noEmit # Type-check TypeScript
npm run build    # Production build
```
