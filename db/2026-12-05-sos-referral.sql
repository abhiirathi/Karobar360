-- Sankhya OS · referral codes start with SOS- instead of K360- · 5 Dec 2026
-- Run once in the Supabase SQL editor.
-- 1. Every new code is written as SOS-XXXXXX (k_new_ref may still make K360-XXXXXX; the trigger rewrites it).
-- 2. Codes already given out change to SOS- with the same six letters.
-- The app also turns a typed or linked K360-XXXXXX into SOS-XXXXXX, so old links keep working.
begin;

create or replace function k_ref_sos() returns trigger language plpgsql as $$
begin
  if new.ref_code like 'K360-%' then new.ref_code := 'SOS-' || substr(new.ref_code, 6); end if;
  return new;
end $$;

drop trigger if exists k_installs_ref_sos on k_installs;
create trigger k_installs_ref_sos before insert or update of ref_code on k_installs
  for each row execute function k_ref_sos();

update k_installs set ref_code = 'SOS-' || substr(ref_code, 6) where ref_code like 'K360-%';
update k_referrals set code = 'SOS-' || substr(code, 6) where code like 'K360-%';

commit;

-- Check: should show 0
select count(*) as old_codes_left from k_installs where ref_code like 'K360-%';
