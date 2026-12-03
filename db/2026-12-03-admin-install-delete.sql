-- Sankhya OS · /admin Delete install · 3 Dec 2026
-- Run once in the Supabase SQL editor. Safe to run again.
-- Deletes one install (test copies). Refuses an install that has invoices or receipts in the admin ledger.
-- Codes it used stay "used" (they can't be handed out again); referrals to or from it are removed.
-- A pen drive whose install is deleted gets a fresh trial the next time it is opened online.
create or replace function public.k_admin_install_delete(p_secret text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  if not exists (select 1 from k_installs where id = p_id) then return jsonb_build_object('ok', false); end if;
  if to_regclass('public.k_ledger') is not null and exists (select 1 from k_ledger where install_id = p_id) then
    return jsonb_build_object('error', 'has_ledger');
  end if;
  update k_codes set used_by = null where used_by = p_id;
  update k_installs set referred_by = null where referred_by = p_id;
  delete from k_referrals where referrer = p_id or referee = p_id;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'k_requests' and column_name = 'install_id') then
    execute 'update k_requests set install_id = null where install_id = $1' using p_id;
  end if;
  delete from k_installs where id = p_id;
  return jsonb_build_object('ok', true);
end $function$;
