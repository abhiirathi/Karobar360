-- Sankhya OS · website events for /admin · 12 Dec 2026
-- Run once in the Supabase SQL editor. Safe to run again. Adds a new table only; no saved data is changed.
-- The website records the same events it sends to the Meta Pixel (PageView, Contact, Lead, StartTrial, ViewContent)
-- in its own database, so /admin → Website can show visitors, WhatsApp taps, sign-ups and trials by day, source,
-- campaign, page, city and device. No names, emails, phone numbers or IP addresses are stored: only a random visitor
-- id kept in the visitor's browser, and the city that Vercel reads from the connection.

create table if not exists public.k_events (
  id bigserial primary key,
  at timestamptz not null default now(),
  event text not null,
  path text not null default '',
  visitor text not null default '',
  session text not null default '',
  source text not null default '',
  medium text not null default '',
  campaign text not null default '',
  device text not null default '',
  city text not null default '',
  region text not null default ''
);
alter table public.k_events enable row level security;
create index if not exists k_events_at on public.k_events (at);

create or replace function public.k_event_add(p_secret text, p_event text, p_path text, p_visitor text, p_session text,
  p_source text, p_medium text, p_campaign text, p_device text, p_city text, p_region text)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform k_chk(p_secret);
  if p_event is null or p_event not in ('PageView', 'Contact', 'Lead', 'StartTrial', 'ViewContent') then
    return jsonb_build_object('ok', false);
  end if;
  insert into k_events (event, path, visitor, session, source, medium, campaign, device, city, region)
  values (p_event, left(coalesce(p_path, ''), 200), left(coalesce(p_visitor, ''), 40), left(coalesce(p_session, ''), 40),
          left(lower(coalesce(p_source, '')), 80), left(lower(coalesce(p_medium, '')), 60), left(coalesce(p_campaign, ''), 120),
          left(coalesce(p_device, ''), 20), left(coalesce(p_city, ''), 80), left(coalesce(p_region, ''), 40));
  return jsonb_build_object('ok', true);
end $function$;

-- Key statistics for the last p_days days (India time), worked out in the database so /admin gets totals, not rows.
create or replace function public.k_admin_web_stats(p_secret text, p_days int)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  d int := greatest(1, least(coalesce(p_days, 30), 365));
  since timestamptz := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' - make_interval(days => d - 1);
  prev timestamptz := since - make_interval(days => d);
  out jsonb;
begin
  perform k_chk(p_secret);
  with e as (select * from k_events where at >= since),
  p as (select * from k_events where at >= prev and at < since),
  tot as (
    select count(distinct visitor) filter (where visitor <> '') visitors,
           count(distinct session) filter (where session <> '') sessions,
           count(*) filter (where event = 'PageView') pageviews,
           count(*) filter (where event = 'Contact') contacts,
           count(distinct visitor) filter (where event = 'Contact') contact_visitors,
           count(*) filter (where event = 'ViewContent') demos,
           count(distinct visitor) filter (where event = 'Lead') leads,
           count(*) filter (where event = 'StartTrial') trials
    from e),
  ptot as (
    select count(distinct visitor) filter (where visitor <> '') visitors,
           count(*) filter (where event = 'PageView') pageviews,
           count(*) filter (where event = 'Contact') contacts,
           count(distinct visitor) filter (where event = 'Lead') leads,
           count(*) filter (where event = 'StartTrial') trials
    from p),
  days as (select generate_series(0, d - 1) i),
  daily as (
    select to_char((since at time zone 'Asia/Kolkata')::date + days.i, 'YYYY-MM-DD') as day,
           count(distinct e.visitor) filter (where e.visitor <> '') visitors,
           count(e.id) filter (where e.event = 'PageView') pageviews,
           count(e.id) filter (where e.event = 'Contact') contacts,
           count(distinct e.visitor) filter (where e.event = 'Lead') leads,
           count(e.id) filter (where e.event = 'StartTrial') trials
    from days left join e on (e.at at time zone 'Asia/Kolkata')::date = (since at time zone 'Asia/Kolkata')::date + days.i
    group by days.i order by days.i),
  firsts as (select distinct on (session) session, source, medium, campaign from e where session <> '' order by session, at),
  bysess as (
    select f.source, f.medium, f.campaign, e.session, e.visitor, e.event from e join firsts f using (session)),
  src as (
    select coalesce(nullif(source, ''), 'direct') source, coalesce(nullif(medium, ''), '') medium,
           count(distinct visitor) visitors, count(distinct visitor) filter (where event = 'Contact') contacts,
           count(distinct visitor) filter (where event = 'Lead') leads, count(*) filter (where event = 'StartTrial') trials
    from bysess group by 1, 2 order by visitors desc limit 15),
  camp as (
    select campaign, coalesce(nullif(source, ''), 'direct') source,
           count(distinct visitor) visitors, count(distinct visitor) filter (where event = 'Contact') contacts,
           count(distinct visitor) filter (where event = 'Lead') leads, count(*) filter (where event = 'StartTrial') trials
    from bysess where campaign <> '' group by 1, 2 order by visitors desc limit 15),
  pages as (
    select path, count(*) views, count(distinct visitor) visitors from e where event = 'PageView' group by 1 order by views desc limit 15),
  cities as (
    select coalesce(nullif(city, ''), 'Unknown') city, max(region) region, count(distinct visitor) visitors,
           count(distinct visitor) filter (where event = 'Lead') leads
    from e group by 1 order by visitors desc limit 15),
  devices as (
    select coalesce(nullif(device, ''), 'Unknown') device, count(distinct visitor) visitors from e group by 1 order by visitors desc),
  recent as (
    select at, event, path, coalesce(nullif(source, ''), 'direct') source, city, device from k_events order by at desc limit 40)
  select jsonb_build_object(
    'days', d, 'since', since,
    'total', (select to_jsonb(tot) from tot),
    'previous', (select to_jsonb(ptot) from ptot),
    'daily', coalesce((select jsonb_agg(to_jsonb(daily)) from daily), '[]'),
    'sources', coalesce((select jsonb_agg(to_jsonb(src)) from src), '[]'),
    'campaigns', coalesce((select jsonb_agg(to_jsonb(camp)) from camp), '[]'),
    'pages', coalesce((select jsonb_agg(to_jsonb(pages)) from pages), '[]'),
    'cities', coalesce((select jsonb_agg(to_jsonb(cities)) from cities), '[]'),
    'devices', coalesce((select jsonb_agg(to_jsonb(devices)) from devices), '[]'),
    'recent', coalesce((select jsonb_agg(to_jsonb(recent)) from recent), '[]'),
    'first', (select min(at) from k_events)
  ) into out;
  return out;
end $function$;
