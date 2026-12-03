-- Sankhya OS · /admin Ledgers tab and invoices · 1 Dec 2026
-- Run once in the Supabase SQL editor (project uanjptxexthdhiidnxyv). Safe to run again.
-- One ledger per paying customer (install): bills for each year (package, MRP, discount), receipts and credit notes.
-- Only the server reaches it: the table has no policies, and each function first checks K360_SECRET (k_chk), like every other k_ table.

create table if not exists public.k_ledger (
  id uuid primary key default gen_random_uuid(),
  install_id uuid not null references public.k_installs(id) on delete cascade,
  kind text not null check (kind in ('bill', 'receipt', 'credit')),
  date date not null default current_date,
  pack text,
  period_from date,
  period_to date,
  mrp numeric not null default 0,
  discount_pct numeric not null default 0,
  amount numeric not null check (amount >= 0),
  mode text not null default '',
  ref text not null default '',
  note text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists k_ledger_install on public.k_ledger (install_id, date);
-- Each bill is an invoice: SOS/2026-27/0001, one series per financial year (April to March).
alter table public.k_ledger add column if not exists invoice_no text;
create unique index if not exists k_ledger_invoice_no on public.k_ledger (invoice_no) where invoice_no is not null;
alter table public.k_ledger enable row level security; -- no policies: only the functions below read or write it

create or replace function public.k_admin_ledger(p_secret text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  return coalesce((select jsonb_agg(to_jsonb(l) order by l.date, l.created_at) from k_ledger l), '[]'::jsonb);
end $function$;

create or replace function public.k_admin_ledger_save(p_secret text, p_id uuid, p_install uuid, p_kind text, p_date date, p_pack text,
  p_from date, p_to date, p_mrp numeric, p_discount numeric, p_amount numeric, p_mode text, p_ref text, p_note text, p_by text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare r k_ledger; d date := coalesce(p_date, current_date); fy int; pre text; n int; no text;
begin
  perform k_chk(p_secret);
  if p_id is null then
    if p_kind = 'bill' then
      fy := case when extract(month from d) >= 4 then extract(year from d)::int else extract(year from d)::int - 1 end;
      pre := 'SOS/' || fy || '-' || lpad(((fy + 1) % 100)::text, 2, '0') || '/';
      perform pg_advisory_xact_lock(hashtext('k_ledger_invoice_no'));
      select coalesce(max(substring(invoice_no from length(pre) + 1)::int), 0) + 1 into n from k_ledger where invoice_no like pre || '%';
      no := pre || lpad(n::text, 4, '0');
    end if;
    insert into k_ledger (install_id, kind, date, pack, period_from, period_to, mrp, discount_pct, amount, mode, ref, note, created_by, invoice_no)
    values (p_install, p_kind, d, p_pack, p_from, p_to, coalesce(p_mrp, 0), coalesce(p_discount, 0), p_amount, coalesce(p_mode, ''), coalesce(p_ref, ''), coalesce(p_note, ''), coalesce(p_by, ''), no)
    returning * into r;
  else
    update k_ledger set kind = p_kind, date = coalesce(p_date, date), pack = p_pack, period_from = p_from, period_to = p_to, mrp = coalesce(p_mrp, 0),
      discount_pct = coalesce(p_discount, 0), amount = p_amount, mode = coalesce(p_mode, ''), ref = coalesce(p_ref, ''), note = coalesce(p_note, '')
    where id = p_id returning * into r;
  end if;
  return to_jsonb(r);
end $function$;

create or replace function public.k_admin_ledger_delete(p_secret text, p_id uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  delete from k_ledger where id = p_id;
  return jsonb_build_object('ok', found);
end $function$;

