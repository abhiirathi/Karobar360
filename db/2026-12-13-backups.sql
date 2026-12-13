-- Sankhya OS · restore points for every company · 13 Dec 2026
-- Run once in the Supabase SQL editor. Safe to run again. Adds a new table and functions only; no saved data is changed.
--
-- What it keeps:
--   daily           a copy of a company's whole data, taken before the first change of each day (kept 35 days)
--   manual          "Save a restore point now" from Settings or /admin (kept 180 days)
--   before-restore  the data as it was just before a restore, so a restore can itself be undone (kept 180 days)
-- Photos and documents are stored separately (k_file_put) and never deleted, so restore points keep only their ids.

create table if not exists public.k_backups (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  kind text not null check (kind in ('daily', 'manual', 'before-restore')),
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  data jsonb not null,
  bytes integer not null default 0,
  created_by text,
  created_at timestamptz not null default now()
);
create unique index if not exists k_backups_daily_once on public.k_backups (org_id, day) where kind = 'daily';
create index if not exists k_backups_org_at on public.k_backups (org_id, created_at desc);
alter table public.k_backups enable row level security;
revoke all on public.k_backups from anon, authenticated;

-- Has this company's daily restore point been taken today (India time)?
create or replace function public.k_backup_has_today(p_secret text, p_org uuid)
 returns boolean language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  return exists (select 1 from k_backups where org_id = p_org and kind = 'daily' and day = (now() at time zone 'Asia/Kolkata')::date);
end $function$;

-- Saves a restore point. A second daily one on the same day is ignored. Old ones are cleared at the same time.
create or replace function public.k_backup_save(p_secret text, p_org uuid, p_kind text, p_data jsonb, p_by text default null)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare v_id uuid;
begin
  perform k_chk(p_secret);
  if p_kind not in ('daily', 'manual', 'before-restore') or p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'bad backup';
  end if;
  insert into k_backups (org_id, kind, data, bytes, created_by)
  values (p_org, p_kind, p_data, length(p_data::text), p_by)
  on conflict (org_id, day) where kind = 'daily' do nothing
  returning id into v_id;
  delete from k_backups where org_id = p_org and (
    (kind = 'daily' and day < (now() at time zone 'Asia/Kolkata')::date - 35) or
    (kind <> 'daily' and created_at < now() - interval '180 days'));
  return v_id;
end $function$;

-- Restore points of one company, newest first, without their data.
create or replace function public.k_backup_list(p_secret text, p_org uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'day', day, 'bytes', bytes, 'by', created_by, 'at', created_at) order by created_at desc)
    from k_backups where org_id = p_org), '[]'::jsonb);
end $function$;

-- One restore point's data (only for its own company).
create or replace function public.k_backup_get(p_secret text, p_org uuid, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  return (select data from k_backups where id = p_id and org_id = p_org);
end $function$;

-- Every company, for the nightly copy kept outside the database and for /admin.
create or replace function public.k_backup_orgs(p_secret text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
      'points', (select count(*) from k_backups b where b.org_id = o.id),
      'last', (select max(b.created_at) from k_backups b where b.org_id = o.id)) order by o.name)
    from k_orgs o), '[]'::jsonb);
end $function$;

