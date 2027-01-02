# System Sketch

**A whiteboard you can walk people through — built for engineers explaining system designs.**

Paste a Mermaid flowchart or sketch on a warm drafting canvas, frame step-by-step **Guided Views**, attach interactive **failure scenarios**, and share direct links to the exact step that explains a decision — no sign-up required.

**Live app:** [system-sketch-drab.vercel.app](https://system-sketch-drab.vercel.app/)

---

## Highlights

- **Guided Views & Direct Step Links:** Turn any sprawling architecture diagram into a playable step-by-step walkthrough and share direct links to individual steps (`/p/[slug]?step=N` or `/gallery/[id]?step=N`).
- **Interactive Failure Scenarios:** Attach live failure triggers to walkthrough steps (`redis-outage`, `duplicate-webhook`, `hot-partition`, `rate-limit-store-outage`, `session-revocation-lag`) that highlight affected components, display before/after metrics, and reset cleanly.
- **Mermaid Code → Diagram (Round-Trip):** Paste Mermaid flowcharts directly from the homepage or **Insert → From Mermaid** into native, editable nodes, bound arrows, dashed lines, and subgraphs as a single undoable action, or copy any board back to Mermaid.
- **Drafting Whiteboard:** Shapes, frames, bound arrows, freehand ink, eraser, image insert, multi-select/group/duplicate, 6 canvas background swatches (with dark-mode variants), **Light / Dark / Follow device** theme, **Clear board** with confirmation & Undo, `⌘K` Command Palette, `⌘F` canvas search, and `?` shortcuts.
- **Architecture Stencils & Personal Library:** 12 built-in system design blocks + 4 reusable multi-node patterns (*Cache-Aside + Singleflight, Transactional Outbox, Retry Queue + DLQ, Primary + Read Replica*), a browser-local **Personal Library** for saving and reusing your own selections across boards, and a **dockable, pinnable desktop library panel** (centered dialog on mobile).
- **Worked System Designs Gallery (`/gallery`):** 6 complete, editable walkthroughs (*Viral URL Shortener, Real-Time Chat & Reconnects, Ride Matching at Rush Hour, Payment Webhooks & Transactional Outbox, Distributed API Rate Limiter,* and *Auth & Instant Session Revocation*) with live failure steps and one-click **Duplicate & edit**.
- **Exports, Imports & Backups:** Export to **PNG (2×)**, **SVG**, **PDF**, editable **`.systemsketch`** (preserving Guided View steps & canvas background), and full **JSON Archive**, plus cloud account backup & restore.
- **Cloud Sync, Collaboration & Publishing:** Optional app-owned accounts (`HttpOnly` JWT cookies), PostgreSQL persistence, guest-to-cloud board import with deduplication, optimistic locking (`409` conflict recovery with *Save as copy* / *Reload latest*), Viewer (`403` read-only) & Editor invite links, threaded comments, named checkpoints, and stable public snapshots (`/p/[slug]`).
- **System Design Practice & Simulators (`/practice`, `/systems`):** 24 progressive 7-chapter challenges (Guided Mode + 45m Timed Mock, bidirectional Practice ↔ Whiteboard sync, 15 verified canonical references with claim-level citations, concrete DDL/wire headers & illustrative scale ladders on the 6 focus challenges, Markdown design package export), 12 deterministic traffic simulators, and the animated **System Design Lab**.

---

## Stack

- **Framework:** Next.js 16 (App Router, Turbopack, React 19, TypeScript)
- **Styling & Motion:** Tailwind CSS v4, Motion for React
- **Database:** PostgreSQL (`pg`)
- **Auth:** App-owned JWT authentication (`jose` + `bcryptjs`) stored exclusively in `HttpOnly` cookies with server-side session revocation and CSRF checks

---

## Key Routes

| Route | Purpose |
|---|---|
| `/` | Landing page with live Viral URL Shortener demo, inline Redis outage trigger, and one-click Mermaid CTA |
| `/gallery` & `/gallery/[designId]` | 6 Worked System Designs with playable Guided Views, live failure scenarios, and **Duplicate & edit** |
| `/boards` | My Boards workspace (local + cloud boards, 4 starter templates, `.systemsketch` import, cloud backup/restore) |
| `/editor/[boardId]` & `/editor/cloud/[boardId]` | Drafting whiteboard editor (Mermaid import, stencils & Personal Library, canvas backgrounds, Guided View, comments, checkpoints, exports) |
| `/p/[slug]` & `/view` | Read-only public walkthrough viewer (with `?step=N` deep links) & portable snapshot viewer |
| `/practice` & `/practice/curriculum/[challengeId]` | 24-challenge 7-chapter System Design Practice curriculum |
| `/practice/[exerciseId]` | 12 deterministic failure & traffic simulators |
| `/systems` | Interactive System Design Lab (3 live animated presets, burst packets, outages, pause/resume) |
| `/about` | Product overview with interactive feature previews |
| `/auth/sign-in`, `/auth/sign-up`, `/profile` | Account authentication & session management |
| `/api/health` | Liveness & PostgreSQL connectivity check |

---

## Environment Variables

Create a `.env` file (or configure in your hosting provider):

```env
# PostgreSQL connection string (required for accounts, cloud boards, and publishing)
DATABASE_URL=postgresql://user:password@host:5432/dbname

# Secret for signing HttpOnly session JWTs (minimum 32 characters)
AUTH_JWT_SECRET=replace-with-a-random-32-plus-character-secret

# Canonical public URL used for OpenGraph metadata and share links
NEXT_PUBLIC_SITE_URL=https://system-sketch-drab.vercel.app
```

> Guest whiteboard editing, Guided Views, Mermaid import, `.systemsketch` export/import, the Worked Gallery, System Lab, and System Design Practice all work locally even without `DATABASE_URL`.

---

## Database Migrations

Apply all 5 SQL migrations in order against your PostgreSQL database:

```bash
psql "$DATABASE_URL" -f supabase/migrations/20261218000001_init_system_sketch.sql
psql "$DATABASE_URL" -f supabase/migrations/20261219000001_app_owned_auth.sql
psql "$DATABASE_URL" -f supabase/migrations/20261220000001_board_collaboration.sql
psql "$DATABASE_URL" -f supabase/migrations/20261231000001_comments_and_checkpoints.sql
psql "$DATABASE_URL" -f supabase/migrations/20270102000001_board_canvas_background.sql
```

---

## Local Development

```bash
npm install
npm run dev
```

## Verification & Production Build

```bash
npm test          # Verifies 24 challenges, canonical references, 6 gallery boards, 12 simulators & Mermaid/selection ops
npm run lint
npx tsc --noEmit
npm run build
npm run start
```

## Deployment Checklist

1. Set `DATABASE_URL`, `AUTH_JWT_SECRET` (32+ random characters), and `NEXT_PUBLIC_SITE_URL` in production.
2. Apply all 5 SQL migrations in `supabase/migrations/`.
3. Verify `GET /api/health` returns `200` with `"database": "connected"` and `"authConfigured": true`.
4. Smoke-test Mermaid import, Guided View playback, live failure triggers, cloud save/publish, and signed-out `/p/[slug]?step=N` on the live URL.
