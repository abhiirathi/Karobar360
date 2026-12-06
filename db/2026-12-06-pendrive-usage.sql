-- Sankhya OS · pen drive usage log · 6 Dec 2026
-- Run once in the Supabase SQL editor. Safe to run again. Adds columns only; no saved data is changed.
-- The pen drive counts the days it is opened, active minutes and minutes per screen, also offline, and sends that log
-- with its next online licence check. /api/install merges it with what is stored and saves it here; /admin shows it.
alter table public.k_installs add column if not exists usage jsonb;
alter table public.k_installs add column if not exists usage_at timestamptz;

create or replace function public.k_install_usage_save(p_secret text, p_id uuid, p_usage jsonb)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  if p_usage is null or jsonb_typeof(p_usage) <> 'object' or length(p_usage::text) > 300000 then
    return jsonb_build_object('ok', false);
  end if;
  update k_installs set usage = p_usage, usage_at = now() where id = p_id;
  return jsonb_build_object('ok', found);
end $function$;
