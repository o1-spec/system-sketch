-- System Sketch: Cloud Boards, Guided View & Atomic Public Publishing
-- Run with Supabase CLI (`supabase db push` / `supabase migration up`) or SQL Editor.

create extension if not exists pgcrypto;

-- 1. Private author drafts & cloud boards
create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled Board',
  elements jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  revision integer not null default 1 check (revision >= 1),
  source_local_id text null,
  public_slug text null unique,
  published_revision integer null,
  published_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Fast owner listing ordered by recently edited
create index if not exists boards_owner_updated_idx
  on public.boards (owner_id, updated_at desc);

-- Idempotent local-board import: one cloud board per (owner_id, source_local_id)
create unique index if not exists boards_owner_source_local_uidx
  on public.boards (owner_id, source_local_id)
  where source_local_id is not null;

-- 2. Published read-only snapshots (separate from private drafts)
create table if not exists public.published_boards (
  slug text primary key,
  board_id uuid not null unique references public.boards(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  elements jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  published_revision integer not null,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists published_boards_owner_idx
  on public.published_boards (owner_id);

-- 3. Row-Level Security (RLS)
alter table public.boards enable row level security;
alter table public.published_boards enable row level security;

-- Boards: ONLY the owner can read, create, update, or delete private drafts
drop policy if exists "boards_owner_select" on public.boards;
create policy "boards_owner_select"
  on public.boards for select
  to authenticated
  using (auth.uid() = owner_id);

drop policy if exists "boards_owner_insert" on public.boards;
create policy "boards_owner_insert"
  on public.boards for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "boards_owner_update" on public.boards;
create policy "boards_owner_update"
  on public.boards for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "boards_owner_delete" on public.boards;
create policy "boards_owner_delete"
  on public.boards for delete
  to authenticated
  using (auth.uid() = owner_id);

-- Published boards: anyone (anon or authenticated) can read published snapshots;
-- ONLY the owner can create, update, or remove their published snapshot.
drop policy if exists "published_boards_public_select" on public.published_boards;
create policy "published_boards_public_select"
  on public.published_boards for select
  to anon, authenticated
  using (true);

drop policy if exists "published_boards_owner_insert" on public.published_boards;
create policy "published_boards_owner_insert"
  on public.published_boards for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "published_boards_owner_update" on public.published_boards;
create policy "published_boards_owner_update"
  on public.published_boards for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "published_boards_owner_delete" on public.published_boards;
create policy "published_boards_owner_delete"
  on public.published_boards for delete
  to authenticated
  using (auth.uid() = owner_id);

-- 4. Atomic optimistic-concurrency draft save
create or replace function public.save_board_draft(
  p_board_id uuid,
  p_expected_revision integer,
  p_title text,
  p_elements jsonb,
  p_steps jsonb
)
returns table (
  id uuid,
  title text,
  revision integer,
  public_slug text,
  published_revision integer,
  published_at timestamptz,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = public
as $$
begin
  return query
  update public.boards as b
  set
    title = coalesce(nullif(btrim(p_title), ''), 'Untitled Board'),
    elements = p_elements,
    steps = p_steps,
    revision = b.revision + 1,
    updated_at = now()
  where b.id = p_board_id
    and b.owner_id = auth.uid()
    and b.revision = p_expected_revision
  returning
    b.id,
    b.title,
    b.revision,
    b.public_slug,
    b.published_revision,
    b.published_at,
    b.updated_at;
end;
$$;

-- 5. Atomic publish / update public snapshot (keeps stable slug across updates)
create or replace function public.publish_board_snapshot(
  p_board_id uuid,
  p_slug text
)
returns table (
  public_slug text,
  published_revision integer,
  published_at timestamptz
)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_board public.boards%rowtype;
  v_slug text;
  v_now timestamptz := now();
begin
  select *
  into v_board
  from public.boards
  where id = p_board_id
    and owner_id = auth.uid()
  for update;

  if not found then
    raise exception 'BOARD_NOT_FOUND';
  end if;

  v_slug := coalesce(v_board.public_slug, p_slug);

  insert into public.published_boards (
    slug,
    board_id,
    owner_id,
    title,
    elements,
    steps,
    published_revision,
    published_at,
    updated_at
  )
  values (
    v_slug,
    v_board.id,
    v_board.owner_id,
    v_board.title,
    v_board.elements,
    v_board.steps,
    v_board.revision,
    coalesce(v_board.published_at, v_now),
    v_now
  )
  on conflict (board_id) do update
  set
    title = excluded.title,
    elements = excluded.elements,
    steps = excluded.steps,
    published_revision = excluded.published_revision,
    updated_at = v_now;

  update public.boards
  set
    public_slug = v_slug,
    published_revision = v_board.revision,
    published_at = coalesce(v_board.published_at, v_now)
  where id = v_board.id
    and owner_id = auth.uid();

  return query
  select v_slug, v_board.revision, coalesce(v_board.published_at, v_now);
end;
$$;

-- 6. Atomic unpublish (immediately removes public snapshot)
create or replace function public.unpublish_board_snapshot(
  p_board_id uuid
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.published_boards
  where board_id = p_board_id
    and owner_id = auth.uid();

  get diagnostics v_deleted = row_count;

  update public.boards
  set
    published_revision = null,
    published_at = null
  where id = p_board_id
    and owner_id = auth.uid();

  return v_deleted > 0;
end;
$$;

grant execute on function public.save_board_draft(uuid, integer, text, jsonb, jsonb) to authenticated;
grant execute on function public.publish_board_snapshot(uuid, text) to authenticated;
grant execute on function public.unpublish_board_snapshot(uuid) to authenticated;
