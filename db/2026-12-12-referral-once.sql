-- Sankhya OS · referral rules of 12 Dec 2026 · run once in the Supabase SQL editor (project uanjptxexthdhiidnxyv). Safe to run again.
-- 1. Each referral code can be used only once: a code that already brought in a new customer is not attached again.
-- 2. The referrer's reward is always cashback (no more renewal discount). It is paid once the referrer has used
--    Sankhya OS for the configured days (60); /admin → Referrals shows when each cashback falls due.
-- Referrals made before this keep their reward. Only the two functions change; no saved data is touched.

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
  else
    update k_installs set last_seen = now(),
      kind = case when i.kind in ('web','app') and p_kind in ('web','app') then p_kind else i.kind end,
      company = case when coalesce(p_company,'') <> '' then left(p_company,160) else company end,
      email = case when email = '' then left(lower(coalesce(p_email,'')),160) else email end,
      phone = case when phone = '' then left(coalesce(p_phone,''),40) else phone end,
      version = case when coalesce(p_version,'') <> '' then left(p_version,40) else version end,
      machine = case when coalesce(p_machine,'') <> '' then left(p_machine,120) else machine end
    where id = i.id returning * into i;
  end if;
  -- Referral: only for an account not yet referred or paid, and only with a code nobody has used yet.
  if i.referred_by is null and coalesce(p_ref,'') <> '' and i.license_until is null then
    select * into r from k_installs where ref_code = upper(trim(p_ref)) and id <> i.id for update;
    if r.id is not null and not exists (select 1 from k_referrals where referrer = r.id) then
      update k_installs set referred_by = r.id where id = i.id returning * into i;
      insert into k_referrals(referrer, referee, code) values (r.id, i.id, r.ref_code) on conflict do nothing;
    end if;
  end if;
  return k_inst_json(i);
end $function$;

create or replace function public.k_code_redeem(p_secret text, p_install uuid, p_code text, p_cashback_after integer)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare c k_codes; i k_installs; f k_referrals;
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
    -- The referrer always earns cashback; it is paid once they have used Sankhya OS for p_cashback_after days.
    update k_referrals set status = 'bought', bought_at = now(), reward = 'cashback' where id = f.id;
  end if;
  return k_inst_json(i);
end $function$;
