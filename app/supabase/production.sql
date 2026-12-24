-- Flat Planner · what the public site needs on top of schema.sql. Run once in the Supabase SQL editor, after schema.sql.
-- It can be run again without harm. Run it together with publishing the version of the app that signs people up by letter:
-- the older version creates accounts through register_user, which is closed here.
begin;

-- ───────── accounts: only the normal sign-up of Supabase, which sends a letter and limits the number of tries ─────────
-- register_user confirmed any address without asking its owner and could be called without limit.
revoke execute on function public.register_user(text, text) from public, anon, authenticated;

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
