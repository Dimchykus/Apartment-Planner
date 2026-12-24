-- Flat Planner · online mod. Run once in the Supabase SQL editor, then run production.sql.
create table if not exists public.flats (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  owner_name  text not null default 'Anonymous' check (char_length(owner_name) <= 40),
  title       text not null check (char_length(title) between 1 and 80),
  rooms       int  not null default 0,
  area        numeric not null default 0,
  is_public   boolean not null default false,   -- shown in the gallery
  allow_copy  boolean not null default false,   -- others may copy it into their own flats
  data        json  not null check (pg_column_size(data) < 4000000),  -- { rec: UserFlat, save: FlatSave }. json, NOT jsonb: jsonb reorders object keys, and the numbering of corners / walls follows their order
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

-- tables made with the first version had jsonb: change it (the order of keys already lost in old rows is back only when the owner publishes again)
do $$ begin
  if (select data_type from information_schema.columns where table_schema = 'public' and table_name = 'flats' and column_name = 'data') = 'jsonb' then
    alter table public.flats alter column data type json using data::text::json;
  end if;
end $$;

-- ───────── editing by password ─────────
-- The owner can always edit. Anybody else needs the password the owner set; it is checked here, never in the browser,
-- and kept only as a bcrypt hash in a table nobody can read (no policies). Five wrong tries lock the flat for 10 minutes.
create extension if not exists pgcrypto with schema extensions;

alter table public.flats add column if not exists has_password boolean not null default false;

create table if not exists public.flat_secrets (
  flat_id      uuid primary key references public.flats(id) on delete cascade,
  hash         text not null,
  fails        int not null default 0,
  locked_until timestamptz
);
alter table public.flat_secrets enable row level security;  -- no policies: only the functions below can touch it
revoke all on table public.flat_secrets from anon, authenticated;

-- updated_at moves only when the plan data changes (not when the owner hides the flat): it is what the editors compare to notice a clash
create or replace function public.flats_touch() returns trigger language plpgsql as $$
begin
  if new.data::text is distinct from old.data::text then new.updated_at := now(); end if;
  return new;
end $$;
drop trigger if exists flats_touch on public.flats;
create trigger flats_touch before update on public.flats for each row execute function public.flats_touch();

-- 'ok' | 'wrong' | 'locked' | 'none' (no password is set)
create or replace function public._flat_pw(p_id uuid, p_password text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare s public.flat_secrets%rowtype; good boolean;
begin
  select * into s from public.flat_secrets where flat_id = p_id for update;
  if not found then return 'none'; end if;
  if s.locked_until is not null and s.locked_until > now() then return 'locked'; end if;
  good := s.hash = crypt(coalesce(p_password, ''), s.hash);
  if good then
    update public.flat_secrets set fails = 0, locked_until = null where flat_id = p_id;
    return 'ok';
  end if;
  if s.fails + 1 >= 5 then
    update public.flat_secrets set fails = 0, locked_until = now() + interval '10 minutes' where flat_id = p_id;
  else
    update public.flat_secrets set fails = s.fails + 1 where flat_id = p_id;
  end if;
  return 'wrong';
end $$;
revoke all on function public._flat_pw(uuid, text) from public, anon, authenticated;

create or replace function public.check_flat_password(p_id uuid, p_password text) returns text
language sql security definer set search_path = public as $$ select public._flat_pw(p_id, p_password) $$;

-- owner only: set, change or (empty text) remove the password
create or replace function public.set_flat_password(p_id uuid, p_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from public.flats where id = p_id and owner = auth.uid()) then raise exception 'not the owner'; end if;
  if coalesce(p_password, '') = '' then
    delete from public.flat_secrets where flat_id = p_id;
    update public.flats set has_password = false where id = p_id;
  else
    if char_length(p_password) < 4 then raise exception 'password too short'; end if;
    insert into public.flat_secrets (flat_id, hash) values (p_id, crypt(p_password, gen_salt('bf')))
      on conflict (flat_id) do update set hash = excluded.hash, fails = 0, locked_until = null;
    update public.flats set has_password = true where id = p_id;
  end if;
end $$;

-- save changes to the plan data: the owner, or somebody with the password. p_base = the updated_at the editor started from.
drop function if exists public.edit_flat(uuid, text, jsonb, timestamptz);
create or replace function public.edit_flat(p_id uuid, p_password text, p_data json, p_base timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f public.flats%rowtype; st text; t timestamptz;
begin
  select * into f from public.flats where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'missing'); end if;
  if f.owner is distinct from auth.uid() then return jsonb_build_object('ok', false, 'error', 'wrong'); end if;  -- only the author edits (the password feature was removed from the app)
  if pg_column_size(p_data) >= 4000000 then return jsonb_build_object('ok', false, 'error', 'toobig'); end if;
  if p_base is not null and f.updated_at > p_base then return jsonb_build_object('ok', false, 'error', 'conflict'); end if;
  update public.flats set data = p_data where id = p_id returning updated_at into t;
  return jsonb_build_object('ok', true, 'updated_at', t);
end $$;

grant execute on function public.check_flat_password(uuid, text), public.set_flat_password(uuid, text), public.edit_flat(uuid, text, json, timestamptz) to anon, authenticated;

-- ───────── sign-up without e-mail confirmation ─────────
-- NOT USED ANY MORE: production.sql closes this function, the app signs people up with the normal sign-up of Supabase and a letter.
-- The app created accounts with this function (the e-mail counts as confirmed at once) and then signs in with the password.
-- Nobody gets a letter. (Alternative: switch "Confirm email" off in the dashboard and use the plain sign-up.)
create or replace function public.register_user(p_email text, p_password text) returns text
language plpgsql security definer set search_path = public, auth, extensions as $$
declare uid uuid := gen_random_uuid(); em text := lower(trim(coalesce(p_email, '')));
begin
  if em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then return 'invalid_email'; end if;
  if char_length(coalesce(p_password, '')) < 6 then return 'weak_password'; end if;
  if exists (select 1 from auth.users where lower(email) = em) then return 'exists'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, crypt(p_password, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  return 'ok';
end $$;
grant execute on function public.register_user(text, text) to anon, authenticated;

-- Editing by password is no longer used by the app: only the author (signed in) can save changes.
revoke execute on function public.check_flat_password(uuid, text), public.set_flat_password(uuid, text) from public, anon, authenticated;
