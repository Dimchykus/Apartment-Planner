-- Flat Planner · online mod. Run once in the Supabase SQL editor.
create table if not exists public.flats (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  owner_name  text not null default 'Anonymous' check (char_length(owner_name) <= 40),
  title       text not null check (char_length(title) between 1 and 80),
  rooms       int  not null default 0,
  area        numeric not null default 0,
  is_public   boolean not null default false,   -- shown in the gallery
  allow_copy  boolean not null default false,   -- others may copy it into their own flats
  data        jsonb not null check (pg_column_size(data) < 4000000),  -- { rec: UserFlat, save: FlatSave }
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists flats_public_idx on public.flats (is_public, created_at desc);

alter table public.flats enable row level security;

drop policy if exists "read public or own" on public.flats;
create policy "read public or own" on public.flats for select using (is_public or owner = auth.uid());
drop policy if exists "insert own" on public.flats;
create policy "insert own" on public.flats for insert to authenticated with check (owner = auth.uid());
drop policy if exists "update own" on public.flats;
create policy "update own" on public.flats for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "delete own" on public.flats;
create policy "delete own" on public.flats for delete to authenticated using (owner = auth.uid());
