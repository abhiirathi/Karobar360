-- Sankhya OS · error log · 13 Dec 2026
-- Run once in the Supabase SQL editor. Safe to run again. Adds a new table and functions only; no saved data is changed.
-- Crashes in the website, the company app and pen drives, and failed server requests, are grouped by what went wrong
-- (fingerprint): one row per problem, with how often it happened, where and when it was last seen. /admin → Errors.

create table if not exists public.k_errors (
  fingerprint text primary key,
  source text not null,          -- web | server | pendrive
  message text not null,
  stack text,
  url text,
  version text,
  org_name text,
  detail jsonb,
  count integer not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists k_errors_last on public.k_errors (last_at desc);
alter table public.k_errors enable row level security;
revoke all on public.k_errors from anon, authenticated;

-- Records one occurrence. Returns true when this problem is new, or came back after being marked fixed (alert then).
create or replace function public.k_error_add(p_secret text, p_fp text, p_source text, p_message text, p_stack text, p_url text, p_version text, p_org text, p_detail jsonb)
 returns boolean language plpgsql security definer set search_path to 'public'
as $function$
declare v_new boolean;
begin
  perform k_chk(p_secret);
  select (resolved_at is not null) into v_new from k_errors where fingerprint = p_fp;
  if not found then
    insert into k_errors (fingerprint, source, message, stack, url, version, org_name, detail)
    values (left(p_fp, 200), left(p_source, 20), left(p_message, 1000), left(p_stack, 6000), left(p_url, 500), left(p_version, 40), left(p_org, 200), p_detail);
    return true;
  end if;
  update k_errors set count = count + 1, last_at = now(), resolved_at = null,
    url = coalesce(left(p_url, 500), url), version = coalesce(left(p_version, 40), version), org_name = coalesce(left(p_org, 200), org_name), detail = coalesce(p_detail, detail)
  where fingerprint = p_fp;
  return v_new;
end $function$;

create or replace function public.k_admin_errors(p_secret text, p_days integer default 30)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  return coalesce((select jsonb_agg(to_jsonb(e) order by e.last_at desc) from (
    select * from k_errors where last_at > now() - make_interval(days => greatest(1, p_days)) limit 500) e), '[]'::jsonb);
end $function$;

-- Marks a problem fixed. If it happens again it reopens and alerts again.
create or replace function public.k_admin_error_resolve(p_secret text, p_fp text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  update k_errors set resolved_at = now() where fingerprint = p_fp;
  return jsonb_build_object('ok', found);
end $function$;
