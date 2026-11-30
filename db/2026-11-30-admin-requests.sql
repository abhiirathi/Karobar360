-- Karobar360 · /admin Requests tab · 30 Nov 2026
-- Run once in the Supabase SQL editor (project uanjptxexthdhiidnxyv). Safe to run again. Read-only: it lists the
-- contact and service requests already saved by k_request_add (website, company accounts and pen drives).
create or replace function public.k_admin_requests(p_secret text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (select * from k_requests order by created_at desc limit 500) r), '[]'::jsonb);
end $function$;
