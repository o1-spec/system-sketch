alter table public.boards
  add column if not exists canvas_background text not null default 'paper'
  check (canvas_background in ('paper', 'white', 'mist', 'blueprint', 'sand', 'rose'));

alter table public.published_boards
  add column if not exists canvas_background text not null default 'paper'
  check (canvas_background in ('paper', 'white', 'mist', 'blueprint', 'sand', 'rose'));
