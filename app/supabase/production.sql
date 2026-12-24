-- Flat Planner · what the public site needs on top of schema.sql. Run once in the Supabase SQL editor, after schema.sql.
-- It can be run again without harm.
begin;

-- ───────── accounts: any e-mail, no letters ─────────
-- The address counts as confirmed at once, so nobody waits for a letter (the mail of Supabase has a very low limit).
-- The price: an address is not proven to belong to the person, and a forgotten password cannot be restored by letter.
-- Not more than 300 new accounts an hour for the whole site, so a script cannot fill the database.
create or replace function public.register_user(p_email text, p_password text) returns text
language plpgsql security definer set search_path = public, auth, extensions as $$
declare uid uuid := gen_random_uuid(); em text := lower(trim(coalesce(p_email, '')));
begin
  if em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then return 'invalid_email'; end if;
  if char_length(coalesce(p_password, '')) < 8 then return 'weak_password'; end if;
  if exists (select 1 from auth.users where lower(email) = em) then return 'exists'; end if;
  if (select count(*) from auth.users where created_at > now() - interval '1 hour') >= 300 then return 'busy'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em, crypt(p_password, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  return 'ok';
end $$;
revoke all on function public.register_user(text, text) from public;
grant execute on function public.register_user(text, text) to anon, authenticated;

-- "Delete my account": the published flats go with it (on delete cascade)
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ───────── not more than 20 published flats per account (up to 4 MB each) ─────────
create or replace function public.flats_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.owner::text));  -- several inserts at the same moment are counted one after another
  if (select count(*) from public.flats where owner = new.owner) >= 20 then raise exception 'too many flats'; end if;
  return new;
end $$;
drop trigger if exists flats_limit on public.flats;
create trigger flats_limit before insert on public.flats for each row execute function public.flats_limit();

-- ───────── reports about public flats ─────────
-- Read them in the dashboard (Table editor → reports). To take a flat out of the list: set its is_public to false, or delete the row.
create table if not exists public.reports (
  id         bigint generated always as identity primary key,
  flat_id    uuid not null references public.flats(id) on delete cascade,
  reporter   uuid references auth.users(id) on delete set null,
  reason     text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists reports_flat_idx on public.reports (flat_id);
alter table public.reports enable row level security;  -- no policies: written by the function below, read only in the dashboard
revoke all on table public.reports from anon, authenticated;

create or replace function public.report_flat(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.flats where id = p_id and is_public) then return; end if;
  if (select count(*) from public.reports where flat_id = p_id) >= 20 then return; end if;  -- enough to look at it; keeps the table small
  insert into public.reports (flat_id, reporter, reason) values (p_id, auth.uid(), left(trim(p_reason), 500));
end $$;
revoke all on function public.report_flat(uuid, text) from public;
grant execute on function public.report_flat(uuid, text) to anon, authenticated;

commit;
