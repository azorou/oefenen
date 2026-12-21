-- Oefenen – Supabase-Schema (im SQL Editor ausführen; mehrfach ausführbar)
-- Jede Tabelle gehört genau einem Nutzer; Row Level Security erlaubt nur Zugriff auf eigene Zeilen.

create table if not exists public.user_progress (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,   -- xp, streak, settings, scenarios …
  updated_at timestamptz not null default now()
);

create table if not exists public.vocab_reviews (
  user_id    uuid not null references auth.users(id) on delete cascade,
  vocab_id   text not null,
  reps       integer not null default 0,           -- Konfliktlösung: höchste reps gewinnt
  data       jsonb not null default '{}'::jsonb,   -- ease, interval, due, lapses, log[]
  updated_at timestamptz not null default now(),
  primary key (user_id, vocab_id)
);

create table if not exists public.custom_vocab (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         text not null,
  deleted    boolean not null default false,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.daily_plans (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  data       jsonb not null default '{}'::jsonb,   -- duration, tasks[]
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

create index if not exists vocab_reviews_user_updated on public.vocab_reviews (user_id, updated_at desc);

-- Row Level Security
alter table public.user_progress enable row level security;
alter table public.vocab_reviews enable row level security;
alter table public.custom_vocab  enable row level security;
alter table public.daily_plans   enable row level security;

do $$
declare t text;
begin
  foreach t in array array['user_progress','vocab_reviews','custom_vocab','daily_plans'] loop
    execute format('drop policy if exists "%1$s_select_own" on public.%1$s', t);
    execute format('drop policy if exists "%1$s_insert_own" on public.%1$s', t);
    execute format('drop policy if exists "%1$s_update_own" on public.%1$s', t);
    execute format('drop policy if exists "%1$s_delete_own" on public.%1$s', t);
    execute format('create policy "%1$s_select_own" on public.%1$s for select using (auth.uid() = user_id)', t);
    execute format('create policy "%1$s_insert_own" on public.%1$s for insert with check (auth.uid() = user_id)', t);
    execute format('create policy "%1$s_update_own" on public.%1$s for update using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy "%1$s_delete_own" on public.%1$s for delete using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- Anonyme Rolle bekommt keinen Zugriff; angemeldete Nutzer nur über RLS.
revoke all on public.user_progress, public.vocab_reviews, public.custom_vocab, public.daily_plans from anon;
grant select, insert, update, delete on public.user_progress, public.vocab_reviews, public.custom_vocab, public.daily_plans to authenticated;
