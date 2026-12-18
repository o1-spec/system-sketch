create extension if not exists pgcrypto;

create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists app_users_email_idx on public.app_users (lower(email));

create table if not exists public.auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users(id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists auth_sessions_user_active_idx
  on public.auth_sessions (user_id, expires_at)
  where revoked_at is null;

create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.app_users(id) on delete cascade,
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

create index if not exists boards_owner_updated_idx
  on public.boards (owner_id, updated_at desc);

create unique index if not exists boards_owner_source_local_uidx
  on public.boards (owner_id, source_local_id)
  where source_local_id is not null;

create table if not exists public.published_boards (
  slug text primary key,
  board_id uuid not null unique references public.boards(id) on delete cascade,
  owner_id uuid not null references public.app_users(id) on delete cascade,
  title text not null,
  elements jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  published_revision integer not null,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists published_boards_owner_idx
  on public.published_boards (owner_id);

drop policy if exists "boards_owner_select" on public.boards;
drop policy if exists "boards_owner_insert" on public.boards;
drop policy if exists "boards_owner_update" on public.boards;
drop policy if exists "boards_owner_delete" on public.boards;
drop policy if exists "published_boards_public_select" on public.published_boards;
drop policy if exists "published_boards_owner_insert" on public.published_boards;
drop policy if exists "published_boards_owner_update" on public.published_boards;
drop policy if exists "published_boards_owner_delete" on public.published_boards;

alter table public.boards disable row level security;
alter table public.published_boards disable row level security;

drop function if exists public.save_board_draft(uuid, integer, text, jsonb, jsonb);
drop function if exists public.publish_board_snapshot(uuid, text);
drop function if exists public.unpublish_board_snapshot(uuid);

do $$
begin
  if exists (
    select 1 from information_schema.table_constraints
    where table_schema = 'public'
      and table_name = 'boards'
      and constraint_name = 'boards_owner_id_fkey'
  ) then
    alter table public.boards drop constraint boards_owner_id_fkey;
    alter table public.boards
      add constraint boards_owner_id_fkey
      foreign key (owner_id) references public.app_users(id) on delete cascade;
  end if;

  if exists (
    select 1 from information_schema.table_constraints
    where table_schema = 'public'
      and table_name = 'published_boards'
      and constraint_name = 'published_boards_owner_id_fkey'
  ) then
    alter table public.published_boards drop constraint published_boards_owner_id_fkey;
    alter table public.published_boards
      add constraint published_boards_owner_id_fkey
      foreign key (owner_id) references public.app_users(id) on delete cascade;
  end if;
end $$;
