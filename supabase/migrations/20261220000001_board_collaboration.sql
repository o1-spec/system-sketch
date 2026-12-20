alter table public.boards
  add column if not exists collab_invite_token text unique,
  add column if not exists collab_invite_role text not null default 'editor'
    check (collab_invite_role in ('editor', 'viewer'));

create table if not exists public.board_collaborators (
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null references public.app_users(id) on delete cascade,
  role text not null default 'editor' check (role in ('editor', 'viewer')),
  added_by uuid references public.app_users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create index if not exists idx_board_collaborators_user_id
  on public.board_collaborators (user_id);

create index if not exists idx_boards_collab_invite_token
  on public.boards (collab_invite_token)
  where collab_invite_token is not null;
