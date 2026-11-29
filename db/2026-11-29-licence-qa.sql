-- Karobar360 · QA report 29 Nov 2026 · database part
-- Run once in the Supabase SQL editor (project uanjptxexthdhiidnxyv). Safe to run again.
-- The app works without it (it falls back to the old functions), but these close the gaps fully:
--   C1  k_install_peek: read the licence on every data request without writing; touch survives two requests at once (the 503s)
--   M6  a code bought during the trial starts its year when the trial ends, not on the day it is entered
--   M7  a company's trial starts the day the company was created; web and installed app record the edition used last
--   M8  k_rate_hit / k_rate_clear: activation attempts limited per account, IP and drive
--   L6  "Last in" on the Team page follows real use, not only sign-in

create or replace function public.k_install_touch(p_secret text, p_kind text, p_org uuid, p_serial text, p_company text, p_email text, p_phone text, p_version text, p_machine text, p_ref text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare i k_installs; r k_installs; recent int; t_start timestamptz; t_days int;
begin
  perform k_chk(p_secret);
  if p_org is not null then select * into i from k_installs where org_id = p_org;
  elsif coalesce(p_serial,'') <> '' then select * into i from k_installs where kind = p_kind and serial = p_serial;
  else return jsonb_build_object('error', 'no_key'); end if;
  if i.id is null then
    select count(*) into recent from k_installs where first_seen > now() - interval '1 minute';
    if recent >= 30 then return jsonb_build_object('error', 'busy'); end if;
    t_days := coalesce((select nullif(value,'')::int from k_config where key = 'trial_days'), 14);
    t_start := now();
    if p_org is not null then
      select greatest(least(o.created_at, now()), timestamptz '2026-11-29 06:00:00+00') into t_start from k_orgs o where o.id = p_org;
      t_start := coalesce(t_start, now());
    end if;
    begin
      insert into k_installs(kind, org_id, serial, company, email, phone, version, machine, ref_code, trial_start, trial_ends)
      values (p_kind, p_org, nullif(left(coalesce(p_serial,''),120),''), left(coalesce(p_company,''),160), left(lower(coalesce(p_email,'')),160), left(coalesce(p_phone,''),40), left(coalesce(p_version,''),40), left(coalesce(p_machine,''),120), k_new_ref(), t_start, t_start + make_interval(days => t_days))
      returning * into i;
    exception when unique_violation then
      if p_org is not null then select * into i from k_installs where org_id = p_org;
      else select * into i from k_installs where kind = p_kind and serial = p_serial; end if;
      return k_inst_json(i);
    end;
    if coalesce(p_ref,'') <> '' then
      select * into r from k_installs where ref_code = upper(trim(p_ref)) and id <> i.id;
      if r.id is not null then
        update k_installs set referred_by = r.id where id = i.id returning * into i;
        insert into k_referrals(referrer, referee, code) values (r.id, i.id, r.ref_code) on conflict do nothing;
      end if;
    end if;
  else
    update k_installs set last_seen = now(),
      kind = case when i.kind in ('web','app') and p_kind in ('web','app') then p_kind else i.kind end,
      company = case when coalesce(p_company,'') <> '' then left(p_company,160) else company end,
      email = case when email = '' then left(lower(coalesce(p_email,'')),160) else email end,
      phone = case when phone = '' then left(coalesce(p_phone,''),40) else phone end,
      version = case when coalesce(p_version,'') <> '' then left(p_version,40) else version end,
      machine = case when coalesce(p_machine,'') <> '' then left(p_machine,120) else machine end
    where id = i.id returning * into i;
    if i.referred_by is null and coalesce(p_ref,'') <> '' and i.license_until is null then
      select * into r from k_installs where ref_code = upper(trim(p_ref)) and id <> i.id;
      if r.id is not null then
        update k_installs set referred_by = r.id where id = i.id returning * into i;
        insert into k_referrals(referrer, referee, code) values (r.id, i.id, r.ref_code) on conflict do nothing;
      end if;
    end if;
  end if;
  return k_inst_json(i);
end $function$;

create or replace function public.k_install_peek(p_secret text, p_org uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare i k_installs;
begin
  perform k_chk(p_secret);
  select * into i from k_installs where org_id = p_org;
  if i.id is null then return null; end if;
  return k_inst_json(i) || jsonb_build_object('now', now());
end $function$;

create or replace function public.k_code_redeem(p_secret text, p_install uuid, p_code text, p_cashback_after integer)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare c k_codes; i k_installs; f k_referrals; ref k_installs;
begin
  perform k_chk(p_secret);
  select * into i from k_installs where id = p_install;
  if i.id is null then return jsonb_build_object('error', 'no_install'); end if;
  if i.status = 'revoked' then return jsonb_build_object('error', 'revoked'); end if;
  select * into c from k_codes where code = upper(regexp_replace(trim(p_code), '\s', '', 'g')) for update;
  if c.id is null then return jsonb_build_object('error', 'bad_code'); end if;
  if c.status = 'revoked' then return jsonb_build_object('error', 'revoked_code'); end if;
  if c.status = 'used' then return jsonb_build_object('error', case when c.used_by = i.id then 'already_yours' else 'used' end); end if;
  update k_codes set status = 'used', used_by = i.id, used_at = now() where id = c.id;
  update k_installs set license_until = greatest(now(), coalesce(license_until, now()), coalesce(trial_ends, now())) + make_interval(days => c.days), code_id = c.id, last_seen = now()
  where id = i.id returning * into i;
  select * into f from k_referrals where referee = i.id and status = 'joined';
  if f.id is not null then
    select * into ref from k_installs where id = f.referrer;
    update k_referrals set status = 'bought', bought_at = now(),
      reward = case when ref.first_seen <= now() - make_interval(days => coalesce(p_cashback_after, 60)) then 'cashback' else 'discount' end
    where id = f.id;
  end if;
  return k_inst_json(i);
end $function$;

create table if not exists public.k_hits (key text not null, at timestamptz not null default now());
create index if not exists k_hits_key_at on public.k_hits (key, at);
alter table public.k_hits enable row level security;

create or replace function public.k_rate_hit(p_secret text, p_keys text[], p_max integer, p_window integer)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare k text; n int; worst int := 0;
begin
  perform k_chk(p_secret);
  delete from k_hits where at < now() - interval '1 day';
  foreach k in array p_keys loop
    select count(*) into n from k_hits where key = k and at > now() - make_interval(secs => p_window);
    worst := greatest(worst, n);
  end loop;
  if worst >= p_max then return jsonb_build_object('ok', false); end if;
  foreach k in array p_keys loop insert into k_hits(key) values (k); end loop;
  return jsonb_build_object('ok', true, 'left', p_max - worst - 1);
end $function$;

create or replace function public.k_rate_clear(p_secret text, p_keys text[])
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  delete from k_hits where key = any(p_keys);
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.k_me(p_secret text, p_token text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare u public.k_users;
begin
  perform k_chk(p_secret);
  select k_users.* into u from k_sessions join k_users on k_users.id = k_sessions.user_id
  where k_sessions.token = p_token and k_sessions.expires_at > now() and k_users.active;
  if not found then return null; end if;
  if u.last_login is null or u.last_login < now() - interval '10 minutes' then
    update k_users set last_login = now() where id = u.id returning * into u;
  end if;
  return k_user_json(u);
end $function$;
