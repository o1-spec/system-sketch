create table if not exists public.board_comments (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  parent_id uuid references public.board_comments(id) on delete cascade,
  target_type text not null check (target_type in ('element', 'step')),
  target_id text not null,
  author_id uuid not null references public.app_users(id) on delete cascade,
  author_name text not null default '',
  body text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_board_comments_board_target
  on public.board_comments (board_id, target_type, target_id);

create index if not exists idx_board_comments_board_created
  on public.board_comments (board_id, created_at asc);

create table if not exists public.board_checkpoints (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  name text not null,
  elements jsonb not null default '[]'::jsonb,
  steps jsonb not null default '[]'::jsonb,
  created_by uuid references public.app_users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_board_checkpoints_board_created
  on public.board_checkpoints (board_id, created_at desc);
