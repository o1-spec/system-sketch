# System Sketch

A warm drafting whiteboard with step-by-step **Guided Views**, **Mermaid import/export**, **cloud sync & publishing**, and a **24-challenge System Design Practice curriculum** with interactive simulators.

## Stack

- **Framework:** Next.js 16 (App Router, Turbopack, React 19, TypeScript)
- **Styling & Motion:** Tailwind CSS v4, Motion for React
- **Database:** PostgreSQL (`pg`)
- **Auth:** App-owned JWT authentication (`jose` + `bcryptjs`) stored exclusively in `HttpOnly` cookies with server-side session revocation and CSRF checks

## Key Routes

- `/` — Landing page with interactive Guided View demo
- `/boards` — My Boards workspace (local + cloud boards, starter templates, `.systemsketch` import/export)
- `/editor/[boardId]` & `/editor/cloud/[boardId]` — Whiteboard editor (shapes, frames, elbow/curved arrows, sketchy style, laser pointer, image paste, Mermaid round-trip, architecture stencils, minimap, `⌘K` command palette, `⌘F` find, Guided View)
- `/p/[slug]` & `/view` — Read-only public walkthrough viewer & portable snapshot viewer
- `/practice` — 24-challenge System Design curriculum + 12 interactive failure/traffic simulators
- `/systems` — System Design Lab
- `/auth/sign-in`, `/auth/sign-up`, `/profile` — Account management
- `/api/health` — Liveness & PostgreSQL connectivity check

## Environment Variables

Create a `.env` (or configure in your hosting provider):

```env
# PostgreSQL connection string (required for accounts, cloud boards, and publishing)
DATABASE_URL=postgresql://user:password@host:5432/dbname

# Secret for signing HttpOnly session JWTs (minimum 32 characters)
AUTH_JWT_SECRET=replace-with-a-random-32-plus-character-secret

# Canonical public URL used for OpenGraph metadata and share links
NEXT_PUBLIC_SITE_URL=https://your-domain.com
```

> Guest whiteboard editing, Guided Views, `.systemsketch` export/import, and System Design Practice all work locally even without `DATABASE_URL`.

## Database Migrations

Apply the SQL migrations in order against your PostgreSQL database:

```bash
psql "$DATABASE_URL" -f supabase/migrations/20261218000001_init_system_sketch.sql
psql "$DATABASE_URL" -f supabase/migrations/20261219000001_app_owned_auth.sql
psql "$DATABASE_URL" -f supabase/migrations/20261220000001_board_collaboration.sql
psql "$DATABASE_URL" -f supabase/migrations/20261231000001_comments_and_checkpoints.sql
```

## Local Development

```bash
npm install
npm run dev
```

## Verification & Production Build

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
npm run start
```

## Pre-Launch Checklist

1. Set `DATABASE_URL`, `AUTH_JWT_SECRET` (32+ random bytes), and `NEXT_PUBLIC_SITE_URL` in production.
2. Run all three SQL migrations in `supabase/migrations/`.
3. Verify `GET /api/health` returns `200` with `"database": "connected"` and `"authConfigured": true`.
4. Smoke-test sign-up, cloud board save, publish, signed-out `/p/[slug]` walkthrough playback, and unpublish on the live URL.
