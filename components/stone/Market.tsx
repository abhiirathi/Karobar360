"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Eye, EyeOff, ImagePlus, MessageSquareText, FileText, Phone, QrCode, ReceiptText, Share2, Star, Trash2, UserPlus, X } from "lucide-react";
import WhatsAppIcon from "@/components/WhatsAppIcon";
import { dmy, rs, today, uid } from "@/lib/stone/calc";
import { inStock } from "@/lib/stone/godowns";
import { RESERVE_DAYS, addDays, freeSqft, reserveOf, reservedMap } from "@/lib/stone/reserve";
import { emptyParty } from "@/lib/stone/seed";
import type { Block, Quote, Reservation, SlabLot } from "@/lib/stone/types";
import { onShow, publicPrice, slugify, slugProblem, stonePath } from "@/lib/market/project";
import { publicUrl } from "@/lib/market/site";
import { COLOURS, stoneLook, texUrl } from "@/lib/market/stones";
import { nf } from "@/lib/market/calc";
import { alertLead, alertsOn, canAlert, setAlerts } from "@/lib/market/device";
import { forSale, pageFirm, setPageSettings, stockOf } from "@/lib/market/firm";
import type { Lead, LeadStatus, MarketItem, MarketSettings, MarketStats, ShowRule } from "@/lib/market/types";
import { fileSrc } from "./files";
import { QuoteBadge, QuoteForm, QuoteView } from "./Quotes";
import { quoteFromLead, quoteTotals } from "@/lib/stone/quotes";
import { ReserveForm } from "./Reserved";
import type { Ctx } from "./StoneApp";
import { Toggle } from "./Team";
import { Area, Badge, Drawer, Empty, F, Grid, Note, Section, Seg, Sel, Stat, TextIn } from "./ui";

export type MarketInfo = { slugs: Record<string, string>; hidden: boolean; demo: boolean; /** WhatsApp sending is set up on the server */ wa?: boolean; leads: Lead[]; stats: MarketStats };
const SITE = "sankhyaos.co.in";
/** Enquiries of the firm on screen: in the group view all of them. One from before firms had their own pages shows everywhere. */
export const leadsFor = (ls: Lead[], firm?: string | null) => ls.filter((l) => !firm || !l.firm || l.firm === firm);
export const newLeads = (ls: Lead[], firm?: string | null) => leadsFor(ls, firm).filter((l) => l.status === "new").length;
/** The page these screens are about: the firm on screen, else the group's distribution. Its stock and its settings. */
function usePageOf(ctx: Ctx, m: MarketState) {
  const { settings, lots, blocks } = ctx.root, firm = pageFirm(settings, ctx.firm?.id);
  const d = useMemo(() => stockOf({ settings, lots, blocks }, firm), [settings, lots, blocks, firm]);
  const set = d.settings.market ?? {}, slug = (ctx.mode === "cloud" && m.info && !m.info.demo ? m.info.slugs[firm] : set.slug) ?? "";
  return { firm, d, set, slug, live: !!set.on && !!slug };
}

/** The company's marketplace as the server has it: address, enquiries, visits. Asked again every minute while the app is in view. */
export function useMarket(on: boolean): { info: MarketInfo | null; err: string; reload: () => Promise<void>; set: (f: (i: MarketInfo) => MarketInfo) => void; fresh: number } {
  const [info, setInfo] = useState<MarketInfo | null>(null), [err, setErr] = useState(""), known = useRef<Set<string> | null>(null);
  const reload = useCallback(async () => {
    try {
      const r = await fetch("/api/stone/market", { cache: "no-store" }), j = await r.json().catch(() => ({}));
      if (r.ok) {
        const ls: Lead[] = j.leads ?? [];
        if (known.current && alertsOn() && !j.demo) for (const l of ls.filter((x) => x.status === "new" && !known.current!.has(x.id)).slice(0, 3)) void alertLead("", l);
        known.current = new Set(ls.map((l) => l.id));
        setInfo(j); setErr("");
      } else setErr(j.error ?? "Could not load the marketplace. Try again in a minute.");
    } catch { setErr("No connection. Enquiries show when you are online."); }
  }, []);
  useEffect(() => {
    if (!on) return;
    void reload();
    const t = window.setInterval(() => { if (!document.hidden || alertsOn()) void reload(); }, 60_000);
    return () => window.clearInterval(t);
  }, [on, reload]);
  return { info, err, reload, set: (f) => setInfo((i) => (i ? f(i) : i)), fresh: info?.leads.filter((l) => l.status === "new").length ?? 0 };
}
export type MarketState = ReturnType<typeof useMarket>;

const post = async (body: Record<string, unknown>) => {
  try { const r = await fetch("/api/stone/market", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({})); return { ok: r.ok, ...(j as { error?: string; slug?: string; ref?: string }) }; }
  catch { return { ok: false, error: "No connection. Try again when you are online." } as { ok: boolean; error?: string; slug?: string; ref?: string }; }
};

/** A picture made small enough to store, up to `max` pixels on its long side. PNG logos keep a see-through background. */
async function shrink(file: File, max: number, png = false): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const i = new Image(); i.src = url; await i.decode();
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    const g = c.getContext("2d")!; g.imageSmoothingQuality = "high";
    if (!png) { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(i, 0, 0, c.width, c.height);
    return png ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.84);
  } finally { URL.revokeObjectURL(url); }
}

export default function Market({ ctx, page, m }: { ctx: Ctx; page: "page" | "stock" | "leads"; m: MarketState }) {
  if (ctx.mode === "offline") return (
    <Empty title="The marketplace runs from your web account" action={<div className="flex flex-wrap justify-center gap-2"><a className="btn btn-primary" href={`https://www.${SITE}/marketplace/manage`} target="_blank" rel="noreferrer">Open it on the website</a><button className="btn btn-quiet" onClick={() => ctx.go("settings", "data")}>Web account sync</button></div>}>
      Buyers see stock from your web account. Link this pen drive to it in Settings, and your stock on the marketplace updates each time the drive syncs.
    </Empty>
  );
  return page === "leads" ? <Leads ctx={ctx} m={m} /> : page === "stock" ? <OnShow ctx={ctx} m={m} /> : <MyPage ctx={ctx} m={m} />;
}

// ─── My page ───

const RULES: { key: ShowRule; label: string; hint: string }[] = [
  { key: "all", label: "Everything in stock", hint: "New stock shows by itself" },
  { key: "photo", label: "Only with photos", hint: "Shows once it has a photo" },
  { key: "pick", label: "Only what I pick", hint: "Switch on one by one" },
  { key: "off", label: "None", hint: "Not on the marketplace" },
];
const SERVICES = ["Cutting to size", "Edge polishing", "Delivery across India", "Export packing", "Site measurement", "Installation", "Job work"];

function counts(d: ReturnType<typeof stockOf>, m: MarketSettings) {
  const lots = d.lots.filter((l) => l.variety && freeSqft(l) > 0 && onShow(m.slabs, l)), blocks = d.blocks.filter((b) => b.variety && inStock(b) && onShow(m.blocks, b));
  return { lots: lots.length, blocks: blocks.length, sqft: Math.round(lots.reduce((a, l) => a + Math.round(freeSqft(l) * 10) / 10, 0)), noPhoto: lots.filter((l) => !l.photos?.length && !l.slabs?.some((x) => x.photos?.length)).length };
}

function MyPage({ ctx, m }: { ctx: Ctx; m: MarketState }) {
  const pg = usePageOf(ctx, m), S = pg.d.settings, saved: MarketSettings = pg.set, can = ctx.edit("settings"), demo = ctx.mode === "demo" || !!m.info?.demo;
  const [d, setD] = useState<MarketSettings>(saved), [slug, setSlug] = useState(pg.slug || slugify(saved.name || S.company || "").replace(/-/g, "")), [err, setErr] = useState(""), [busy, setBusy] = useState(""), [qr, setQr] = useState("");
  const was = useRef(JSON.stringify(saved));
  // Changed elsewhere (another device, the stock page): take it, unless something is being typed here.
  useEffect(() => { const now = JSON.stringify(S.market ?? {}); if (now !== was.current && JSON.stringify(d) === was.current) setD(S.market ?? {}); was.current = now; }, [S.market]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<MarketSettings>) => { setD((o) => ({ ...o, ...p })); setErr(""); };
  // The address is given on the server the first time the page is opened: it can arrive after this screen.
  const gotSlug = pg.slug;
  useEffect(() => { if (gotSlug) setSlug(gotSlug); }, [gotSlug]);
  const dirty = JSON.stringify(d) !== JSON.stringify(saved), live = pg.live, n = counts(pg.d, d);
  const url = pg.slug ? publicUrl(pg.slug) : "";
  const keep = (x: MarketSettings) => ctx.update((db) => { setPageSettings(db.settings, pg.firm, x); });

  const upload = async (file: File, max: number, png = false): Promise<string | null> => {
    let data = "";
    try { data = await shrink(file, max, png); if (png && data.length > 1_500_000) data = await shrink(file, max); } catch { setErr("Could not read that picture. Use a JPG, PNG or WebP file."); return null; }
    if (ctx.mode !== "cloud") return data;
    const r = await post({ action: "photo", data });
    if (!r.ok || !r.ref) { setErr(r.error ?? "Could not save that photo. Try again."); return null; }
    return r.ref;
  };
  const one = (key: "cover" | "logo", max: number) => async (fs: File[]) => { if (!fs[0]) return; setBusy(key); const r = await upload(fs[0], max, key === "logo"); if (r) set({ [key]: r }); setBusy(""); };
  const many = async (fs: File[]) => { setBusy("photos"); const out: string[] = []; for (const f of fs.slice(0, 12 - (d.photos?.length ?? 0))) { const r = await upload(f, 1600); if (r) out.push(r); } if (out.length) set({ photos: [...(d.photos ?? []), ...out].slice(0, 12) }); setBusy(""); };

  const publish = async () => {
    const s = slug.trim().toLowerCase();
    if (slugProblem(s)) { setErr(slugProblem(s)); return; }
    setBusy("live"); setErr("");
    const next: MarketSettings = { ...d, on: true, slug: s };
    if (ctx.mode === "cloud") {
      const r = await post({ action: "claim", slug: s, firm: pg.firm });
      if (!r.ok) { setErr(r.error ?? "Could not open the page. Try again."); setBusy(""); return; }
      // The logo already printed on the catalogue starts the page off.
      if (!next.logo && S.logo?.startsWith("data:image/")) { const l = await post({ action: "photo", data: S.logo }); if (l.ref) next.logo = l.ref; }
    }
    setD(next); keep(next); setBusy("");
    ctx.say(next.listed === false ? "Your page is live. It is not on the marketplace." : "Your page is live on the marketplace", "good");
    void m.reload();
  };
  const save = async () => {
    const s = slug.trim().toLowerCase(), next = { ...d };
    if (pg.slug && s !== pg.slug) {
      if (slugProblem(s)) { setErr(slugProblem(s)); return; }
      if (ctx.mode === "cloud") { setBusy("save"); const r = await post({ action: "claim", slug: s, firm: pg.firm }); setBusy(""); if (!r.ok) { setErr(r.error ?? "Could not change the address."); return; } }
      next.slug = s; setD(next); void m.reload();
    }
    keep(next); ctx.say(live ? "Page saved. Buyers see it in a few seconds." : "Saved. Nobody sees it until you put it live.", "good");
  };
  const copy = () => { navigator.clipboard?.writeText(url).then(() => ctx.say("Link copied", "good")).catch(() => {}); };
  const showQr = async () => { if (qr) { setQr(""); return; } const Q = (await import("qrcode")).default; setQr(await Q.toDataURL(url, { width: 640, margin: 2 })); };
  const stats = useMemo(() => {
    const cut = addDays(today(), -30); let v = 0, w = 0, e = 0; const by = new Map<string, number>();
    for (const [k, x] of Object.entries(m.info?.stats ?? {})) if (k > cut) { v += x.v ?? 0; w += x.w ?? 0; e += x.e ?? 0; for (const [id, c] of Object.entries(x.l ?? {})) by.set(id, (by.get(id) ?? 0) + c); }
    const name = (id: string) => { const l = ctx.root.lots.find((q) => q.id === id); if (l) return `${l.variety}, lot ${l.lotNo}`; const b = ctx.root.blocks.find((q) => q.id === id); return b ? `${b.variety}, block ${b.no}` : ""; };
    return { v, w, e, top: [...by].map(([id, c]) => ({ t: name(id), c })).filter((x) => x.t).sort((a, b) => b.c - a.c).slice(0, 3) };
  }, [m.info?.stats, ctx.root.lots, ctx.root.blocks]);
  const src = (p?: string) => (p ? fileSrc(p) : "");
  // Separate pieces of text, so each has its Hindi.
  const what = !n.lots && !n.blocks ? <b className="font-semibold">no stock yet</b> : <b className="num font-semibold">{n.lots > 0 && <span>{`${n.lots} slab lots, ${nf(n.sqft)} sq ft`}</span>}{n.lots > 0 && n.blocks > 0 && ", "}{n.blocks > 0 && <span>{`${n.blocks} blocks`}</span>}</b>;

  return (
    <div className="max-w-5xl pb-24">
      {demo && <div className="mb-5"><Note>{m.info?.demo ? "This demo account's stock already shows on the marketplace as the sample company. Bill a sale here and watch its page change. Your own company page opens from your own account." : "In the demo you can set up a page and see how it works. It goes public only from a company account."} <a className="font-medium text-accent underline-offset-4 hover:underline" href="/marketplace/sample-yard" target="_blank" rel="noreferrer">See the sample page</a></Note></div>}
      {m.info?.hidden && <div className="mb-5"><Note tone="neg">Your page has been taken down by the SankhyaOS team. Contact us to bring it back.</Note></div>}
      {m.err && <div className="mb-5"><Note tone="warn">{m.err}</Note></div>}

      <section className="relative overflow-hidden rounded-2xl bg-night bg-cover bg-center p-5 text-white sm:p-7" style={{ backgroundImage: `linear-gradient(90deg, rgba(9,24,18,0.9), rgba(9,24,18,0.55)), url(${texUrl("udaipur")})`, backgroundColor: "#17362a" }}>
        {live ? (
          <>
            <h2 className="text-[1.35rem] font-semibold tracking-tight">Your page is live</h2>
            <p className="mt-1 max-w-[62ch] text-white/80"><span>Buyers see now:</span> {what}. <span>When you add, reserve or bill stock, the page follows within seconds.</span></p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <a className="btn btn-sm bg-white text-[#12241c] hover:bg-white/90" href={ctx.mode === "cloud" ? `/marketplace/${pg.slug}` : "/marketplace/sample-yard"} target="_blank" rel="noreferrer"><ExternalLink size={15} />Open page</a>
              <button className="btn btn-sm bg-white/15 text-white hover:bg-white/25" onClick={copy}><Copy size={15} />Copy link</button>
              <a className="btn btn-sm bg-white/15 text-white hover:bg-white/25" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${d.name || S.company}: see our stone in stock now, with photos and sizes: ${url}`)}`}><WhatsAppIcon size={15} />Share on WhatsApp</a>
              <button className="btn btn-sm bg-white/15 text-white hover:bg-white/25" onClick={showQr}><QrCode size={15} />QR code</button>
            </div>
            <p className="mt-3 truncate text-[0.88rem] text-white/60" translate="no">{url.replace("https://", "")}</p>
            {qr && <div className="mt-4 flex flex-wrap items-center gap-4"><img src={qr} alt="QR code of your page" className="size-40 rounded-lg bg-white" /><a className="btn btn-sm bg-white text-[#12241c]" download={`${pg.slug}-qr.png`} href={qr}>Download to print</a></div>}
          </>
        ) : (
          <>
            <h2 className="text-[1.5rem] font-semibold tracking-tight">Show your stock to architects, builders and homeowners</h2>
            <p className="mt-1.5 max-w-[64ch] text-white/80">Your company gets its own page on the SankhyaOS marketplace, filled from this stock. A lot you add is listed; a lot you bill is gone. Enquiries come here.</p>
            <ul className="mt-4 space-y-1.5 text-[0.95rem] text-white/90">{["Costs, suppliers, customers, racks and notes are never shown", "On the marketplace buyers see a supplier number, not your name or phone", "You choose which stock shows, and whether prices and quantities do", "Switch it off at any time"].map((t) => <li key={t} className="flex gap-2"><Check size={17} className="mt-0.5 shrink-0 text-[#7fd6ae]" />{t}</li>)}</ul>
          </>
        )}
      </section>

      {live && ctx.can("sales") !== "none" && (
        <div className="stats mt-4 grid grid-cols-3 gap-3">
          <Stat label="Page views, 30 days" value={nf(stats.v)} sub={stats.top[0] ? `Most viewed: ${stats.top[0].t}` : undefined} />
          <Stat label="WhatsApp and call taps" value={nf(stats.w)} />
          <Stat label="Enquiries, 30 days" value={nf(stats.e)} sub={m.fresh ? `${m.fresh} waiting for a reply` : undefined} tone={m.fresh ? "warn" : undefined} />
        </div>
      )}
      {!can && <div className="mt-5"><Note>Only the owner, or someone who can change company settings, can edit this page.</Note></div>}

      <fieldset disabled={!can} className="contents">
        <div className="h-8" aria-hidden />
        <Section title="Where buyers find you">
          <Toggle on={d.listed !== false} onChange={(v) => set({ listed: v })} label="List my stock on the SankhyaOS marketplace" hint="Off: only people with your page's link see it. You can also change this in Settings." />
        </Section>

        <Section title="What buyers see">
          <div className="grid gap-5 lg:grid-cols-2">
            {(["slabs", "blocks"] as const).map((k) => (
              <div key={k}><div className="mb-2 text-[0.88rem] font-medium text-ink-2">{k === "slabs" ? "Slabs" : "Blocks"}</div>
                <div className="grid grid-cols-2 gap-2">{RULES.map((r) => { const on = (d[k] ?? "all") === r.key; return <button key={r.key} type="button" aria-pressed={on} onClick={() => set({ [k]: r.key })} className={`focusable rounded-xl px-3.5 py-3 text-left transition-colors ${on ? "bg-accent-soft ring-1 ring-accent" : "bg-surface hover:bg-surface-2"}`}><span className="block text-[0.92rem] font-medium">{r.label}</span><span className="mt-0.5 block text-[0.78rem] text-ink-3">{r.hint}</span></button>; })}</div></div>
            ))}
          </div>
          <p className="mt-3 text-[0.9rem] text-ink-2"><span>With these choices buyers see:</span> {what}.{n.noPhoto > 0 && <> <button type="button" className="font-medium text-accent underline-offset-4 hover:underline" onClick={() => ctx.go("inventory", "gallery")}>{n.noPhoto === 1 ? "1 lot without photos. Add photos" : `${n.noPhoto} lots without photos. Add photos`}</button></>}</p>
          <div className="mt-4">
            <Toggle on={d.qty !== false} onChange={(v) => set({ qty: v })} label="Show how much is free" hint="Sq ft, slab count and the slabs to pick from. Off: only “in stock”." />
          </div>
        </Section>

        <Section title="Prices">
          <div className="grid gap-2 sm:grid-cols-2">
            <Toggle on={!!d.rates} onChange={(v) => set({ rates: v })} label="Show prices of slabs" hint="The selling price of each lot. Off: buyers ask for the price." />
            <Toggle on={!!d.blockRates} onChange={(v) => set({ blockRates: v })} label="Show prices of blocks" hint="For blocks you have given a price in Stock and prices." />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
            <div role="group" aria-label="Slab prices shown" className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-[0.88rem] text-ink-2">Slab prices shown</span>{([["sqft", "Per sq ft"], ["slab", "Per slab"], ["both", "Both"]] as const).map(([k, l]) => <button key={k} type="button" className="chip" data-on={(d.priceBy ?? "sqft") === k} aria-pressed={(d.priceBy ?? "sqft") === k} onClick={() => set({ priceBy: k })}>{l}</button>)}</div>
            <label className="flex items-center gap-2 text-[0.92rem]"><input type="checkbox" className="size-4.5 accent-[var(--accent)]" checked={!!d.nego} onChange={(e) => set({ nego: e.target.checked || undefined })} />Say “Open to offers” beside prices</label>
          </div>
          <p className="mt-3 text-[0.88rem] text-ink-3">One lot or block can differ from this: show or hide its price in Stock and prices. What you paid is never shown.</p>
        </Section>

        <Section title="Pictures">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_11rem]">
            <Drop label="Cover photo" hint="Your yard or showroom, wide" busy={busy === "cover"} src={src(d.cover)} onFiles={one("cover", 1920)} onClear={() => set({ cover: undefined })} className="h-44" />
            <Drop label="Logo" hint="Square is best" busy={busy === "logo"} src={src(d.logo) || (S.logo ?? "")} contain onFiles={one("logo", 600)} onClear={d.logo ? () => set({ logo: undefined }) : undefined} className="h-44" />
          </div>
          <div className="mt-4"><div className="mb-1 text-[0.82rem] font-medium text-ink-2">Yard and work photos</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
              {(d.photos ?? []).map((p, i) => <div key={p.slice(0, 60) + i} className="group relative h-24 overflow-hidden rounded-xl bg-surface-2"><img src={src(p)} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" /><button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => set({ photos: d.photos!.filter((_, q) => q !== i) })} className="focusable absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/55 text-white"><X size={14} /></button></div>)}
              {(d.photos?.length ?? 0) < 12 && <Drop small busy={busy === "photos"} multiple onFiles={many} className="h-24" hint="Up to 12" />}
            </div></div>
        </Section>

        <Section title="About the company">
          <Grid>
            <F label="Name on the page"><TextIn value={d.name ?? ""} onChange={(v) => set({ name: v })} placeholder={S.company} /></F>
            <F label="Page address" hint={<><span translate="no">{`${slug || "…"}.${SITE}`}</span>{!!pg.slug && slug !== pg.slug && <span className="block">Links to your old address will bring people here.</span>}</>}><TextIn value={slug} onChange={(v) => { setSlug(v.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-")); setErr(""); }} placeholder="yourcompany" /></F>
            <F label="One line about you" span={2}><TextIn value={d.tagline ?? ""} onChange={(v) => set({ tagline: v.slice(0, 140) })} placeholder="White marble from our own mines, cut in our own unit" /></F>
            <F label="Your story" span={2} hint="What you are known for, who you supply, what a buyer can see at the yard"><Area rows={5} value={d.about ?? ""} onChange={(v) => set({ about: v.slice(0, 2000) })} /></F>
            <F label="Stones you deal in" span={2} hint="Separate with commas"><Words value={d.works} onChange={(v) => set({ works: v })} placeholder={[...new Set(ctx.root.lots.map((l) => l.variety))].slice(0, 4).join(", ") || "Makrana, Statuario, Udaipur Green"} /></F>
          </Grid>
          <div className="mt-3.5"><div className="mb-1.5 text-[0.82rem] font-medium text-ink-2">What you do</div><div className="flex flex-wrap gap-1.5">{[...new Set([...SERVICES, ...(d.services ?? [])])].map((x) => { const on = !!d.services?.includes(x); return <button key={x} type="button" className="chip" data-on={on} aria-pressed={on} onClick={() => set({ services: on ? d.services!.filter((q) => q !== x) : [...(d.services ?? []), x] })}>{x}</button>; })}</div></div>
          <div className="mt-3.5"><Grid cols={3}>
            <F label="In business since"><TextIn value={d.since ?? ""} onChange={(v) => set({ since: v.replace(/\D/g, "").slice(0, 4) })} placeholder="1998" /></F>
            <F label="Open hours" span={2}><TextIn value={d.hours ?? ""} onChange={(v) => set({ hours: v })} placeholder="Mon to Sat, 9 am to 7 pm" /></F>
          </Grid></div>
        </Section>

        <Section title="When a buyer writes">
          <div className="grid gap-2 sm:grid-cols-2">
            <Toggle on={d.alert !== false} onChange={(v) => set({ alert: v ? undefined : false })} label="Alert on WhatsApp" hint="For every enquiry and every visit booked" />
            <DeviceAlerts say={ctx.say} />
          </div>
          {d.alert !== false && <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-72"><F label="Send it to" hint="Up to 3 numbers, with commas between them. Empty: the WhatsApp for buyers below"><TextIn type="tel" value={d.alertTo ?? ""} onChange={(v) => set({ alertTo: v })} placeholder={d.whatsapp || d.phone || S.phone || "98290 12345, 98280 54321"} /></F></div>
            <button type="button" className="btn btn-quiet mb-6" disabled={busy === "test" || m.info?.wa === false} onClick={async () => { setBusy("test"); const r = await post({ action: "alert-test", to: d.alertTo || d.whatsapp || d.phone || S.phone || "" }); setBusy(""); ctx.say(r.ok ? "Test sent. Look at WhatsApp." : r.error ?? "Could not send. Try again.", r.ok ? "good" : "neg"); }}><WhatsAppIcon size={15} />{busy === "test" ? "Sending…" : "Send me a test"}</button>
          </div>}
          {m.info?.wa === false && d.alert !== false && <div className="mt-2"><Note>WhatsApp alerts start once the SankhyaOS WhatsApp number is approved by Meta. Save your number now; until then each enquiry comes by email, with a button to reply on WhatsApp, and shows here.</Note></div>}
        </Section>

        <Section title="Contact and place">
          <Grid>
            <F label="WhatsApp for buyers"><TextIn type="tel" value={d.whatsapp ?? ""} onChange={(v) => set({ whatsapp: v })} placeholder={S.phone || "98290 12345"} /></F>
            <F label="Phone"><TextIn type="tel" value={d.phone ?? ""} onChange={(v) => set({ phone: v })} placeholder={S.phone || "98290 12345"} /></F>
            <F label="Email for enquiries" hint="Empty: they go to the owner's email"><TextIn type="email" value={d.email ?? ""} onChange={(v) => set({ email: v })} placeholder="sales@yourcompany.in" /></F>
            <F label="Google Maps link" hint="Share → Copy link in Google Maps"><TextIn value={d.map ?? ""} onChange={(v) => set({ map: v })} placeholder="https://maps.app.goo.gl/…" /></F>
            <F label="Yard address" span={2}><TextIn value={d.address ?? ""} onChange={(v) => set({ address: v })} placeholder={S.address || "Plot 12, Makrana Road"} /></F>
            <F label="City"><TextIn value={d.city ?? ""} onChange={(v) => set({ city: v })} placeholder={S.city || "Kishangarh"} /></F>
            <F label="Website"><TextIn value={d.website ?? ""} onChange={(v) => set({ website: v })} placeholder="yourcompany.in" /></F>
            <F label="Instagram"><TextIn value={d.instagram ?? ""} onChange={(v) => set({ instagram: v })} placeholder="yourcompany" /></F>
          </Grid>
          <p className="mt-2 text-[0.82rem] text-ink-3">Empty boxes use what is in Settings → Company.</p>
        </Section>
      </fieldset>

      {can && (
        <div className="sticky bottom-0 max-lg:bottom-[calc(3.9rem+env(safe-area-inset-bottom))] z-20 -mx-4 mt-8 flex flex-wrap items-center gap-3 border-t border-surface-3 bg-ground/95 px-4 pb-[calc(0.8rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10">
          {live ? <button type="button" className="btn btn-primary" disabled={!!busy || (!dirty && slug === pg.slug)} onClick={save}>{busy === "save" ? "Saving…" : "Save page"}</button>
            : <button type="button" className="btn btn-primary" disabled={!!busy || !!m.info?.demo} onClick={publish}>{busy === "live" ? "Opening…" : "Put my page live"}</button>}
          {!live && (dirty || (!!pg.slug && slug !== pg.slug)) && <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={save}>Save for later</button>}
          {err ? <span role="alert" className="text-[0.9rem] text-neg">{err}</span> : <span className="text-[0.88rem] text-ink-3">{live ? (dirty ? "Not saved yet" : "Saved") : <><span>Anyone will be able to see:</span> {what}</>}</span>}
          {live && <button type="button" className="btn btn-quiet btn-sm ml-auto" onClick={() => { const x = { ...saved, on: false }; keep(x); setD(x); ctx.say("Your page is off. Buyers no longer see it.", "good"); }}><EyeOff size={14} />Take page down</button>}
        </div>
      )}
    </div>
  );
}

function Words({ value, onChange, placeholder }: { value?: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [t, setT] = useState((value ?? []).join(", "));
  const parse = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 16);
  useEffect(() => { if (parse(t).join() !== (value ?? []).join()) setT((value ?? []).join(", ")); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <TextIn value={t} onChange={(v) => { setT(v); onChange(parse(v)); }} placeholder={placeholder} />;
}

/** A place to drop or choose a photo, showing the one it holds. */
function Drop({ label, hint, src, busy, contain, multiple, small, onFiles, onClear, className = "" }: { label?: string; hint?: string; src?: string; busy?: boolean; contain?: boolean; multiple?: boolean; small?: boolean; onFiles: (f: File[]) => void; onClear?: () => void; className?: string }) {
  const [over, setOver] = useState(false);
  return (
    <div>
      {label && <div className="mb-1 text-[0.82rem] font-medium text-ink-2">{label}</div>}
      <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"))); }}
        className={`relative grid cursor-pointer place-items-center overflow-hidden rounded-xl border border-dashed text-center transition-colors focus-within:outline-2 focus-within:outline-accent ${over ? "border-accent bg-accent-soft" : "border-surface-3 bg-surface hover:border-data-2"} ${className}`}>
        {src && <img src={src} alt="" className={`absolute inset-0 h-full w-full ${contain ? "bg-white object-contain p-3" : "object-cover"}`} />}
        <span className={`relative inline-flex items-center gap-2 text-[0.86rem] ${src ? "rounded-full bg-black/60 px-3 py-1.5 text-white" : "flex-col px-2 text-ink-2"}`}><ImagePlus size={src ? 14 : small ? 17 : 21} />{busy ? "Saving photo…" : src ? "Change" : small ? "Add photos" : "Choose or drop a photo"}{!src && hint && <span className="text-[0.76rem] text-ink-3">{hint}</span>}</span>
        <input type="file" accept="image/*" multiple={multiple} className="sr-only" onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </label>
      {src && onClear && <button type="button" onClick={onClear} className="mt-1 text-[0.8rem] text-ink-3 hover:text-neg">Remove</button>}
    </div>
  );
}

/** This phone or computer: an alert when a buyer writes, while SankhyaOS is open. */
function DeviceAlerts({ say }: { say: Ctx["say"] }) {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(alertsOn()); }, []);
  if (!canAlert()) return null;
  return <Toggle on={on} onChange={async (v) => { const x = await setAlerts(v); setOn(x); if (v && !x) say("This browser is blocking alerts. Allow notifications for sankhyaos.co.in in its settings.", "neg"); }} label="Alert on this device" hint="Pops up while SankhyaOS is open, even in another tab" />;
}

// ─── Stock on show ───

type Row = { kind: "lot"; x: SlabLot } | { kind: "block"; x: Block };
function OnShow({ ctx, m }: { ctx: Ctx; m: MarketState }) {
  const pg = usePageOf(ctx, m), S = pg.set, all = ctx.root.settings, [q, setQ] = useState(""), [f, setF] = useState<"all" | "on" | "off" | "photo">("all"), [open, setOpen] = useState<Row | null>(null);
  const canLot = ctx.edit("stock") || ctx.edit("sales"), canBlock = ctx.edit("blocks") || ctx.edit("quarry") || ctx.edit("sales");
  const rows = useMemo<Row[]>(() => [...(ctx.firm ? ctx.db.lots : pg.firm ? pg.d.lots : ctx.root.lots).filter((l) => l.variety && freeSqft(l) > 0).map((x) => ({ kind: "lot" as const, x })), ...pg.d.blocks.filter((b) => b.variety && inStock(b)).map((x) => ({ kind: "block" as const, x }))], [ctx.firm, ctx.db.lots, ctx.root.lots, pg.d, pg.firm]);
  const atUnit = (r: Row) => r.kind === "lot" && !forSale(r.x, all);
  const shows = (r: Row) => !atUnit(r) && onShow(r.kind === "lot" ? S.slabs : S.blocks, r.x), pics = (r: Row) => r.x.photos?.length || (r.kind === "lot" && r.x.slabs?.some((s) => s.photos?.length));
  const no = (r: Row) => (r.kind === "lot" ? r.x.lotNo : r.x.no);
  const list = rows.filter((r) => (f === "on" ? shows(r) : f === "off" ? !shows(r) : f === "photo" ? !pics(r) : true) && `${r.x.variety} ${no(r)} ${(r.x.aliases ?? []).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()));
  const change = (r: Row, p: Partial<MarketItem>) => ctx.update((d) => {
    const x = r.kind === "lot" ? d.lots.find((l) => l.id === r.x.id) : d.blocks.find((b) => b.id === r.x.id);
    if (!x) return;
    const n = { ...(x.market ?? {}), ...p };
    for (const k of Object.keys(n) as (keyof MarketItem)[]) if (n[k] === undefined || n[k] === "" || (k === "top" && !n[k])) delete n[k];
    x.market = Object.keys(n).length ? n : undefined;
  });
  const priceOf = (r: Row) => Math.round(Number(r.x.market?.rate ?? (r.kind === "lot" ? r.x.listRate : 0)) || 0), told = (r: Row) => publicPrice(S, r.x) > 0;
  const on = rows.filter(shows).length, live = pg.live;
  return (
    <div>
      <p className="mb-4 max-w-[70ch] text-ink-2">{live ? "This is your stock as buyers find it. Sold and reserved slabs leave the marketplace by themselves; you never update it twice." : "Your page is not live yet. Set it up under My page; these choices are kept."} {!live && <button className="font-medium text-accent underline-offset-4 hover:underline" onClick={() => ctx.go("market", "page")}>Set up my page</button>}</p>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Seg value={f} onChange={setF} tabs={[{ key: "all", label: "All stock", count: rows.length }, { key: "on", label: "On show", count: on }, { key: "off", label: "Hidden", count: rows.length - on }, { key: "photo", label: "No photo", count: rows.filter((r) => !pics(r)).length }]} />
        <input className="field !w-64 max-sm:!w-full lg:ml-auto" type="search" placeholder="Search quality or number" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!rows.length ? <Empty title="No stock to show yet" action={<button className="btn btn-primary" onClick={() => ctx.go("inventory", "slabs")}>Add stock</button>}>Slabs and blocks you add in Inventory appear here, ready for the marketplace.</Empty>
        : !list.length ? <Empty title="Nothing here">No stock fits this search.</Empty> : (
          <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">
            {list.slice(0, 300).map((r) => {
              const s = shows(r), can = r.kind === "lot" ? canLot : canBlock, p = r.x.photos?.[0], look = stoneLook(r.x.variety, r.x.stoneType);
              return (
                <li key={`${r.kind}${r.x.id}`} className="flex items-center gap-3 px-3 py-2.5 sm:px-4">
                  <span className={`relative h-13 w-20 shrink-0 overflow-hidden rounded-[3px] bg-surface-2 bg-cover ${s ? "" : "opacity-45 grayscale"}`} style={p ? undefined : { backgroundImage: `url(${texUrl(look.tex, true)})` }}>{p && <img src={fileSrc(p)} alt="" loading="lazy" className="h-full w-full object-cover" />}</span>
                  <button type="button" onClick={() => setOpen(r)} className="focusable min-w-0 flex-1 rounded-md text-left">
                    <span className="flex items-center gap-1.5 truncate font-medium">{r.x.market?.top && <Star size={14} className="shrink-0 text-accent" fill="currentColor" aria-label="Shown first" />}<span className="truncate">{r.x.variety}</span></span>
                    <span className="num block truncate text-[0.84rem] leading-normal text-ink-3">{r.kind === "lot" ? `Lot ${r.x.lotNo} · ${r.x.thicknessMm} mm · ${nf(freeSqft(r.x))} sq ft free` : `Block ${r.x.no} · ${r.x.tonnes || r.x.billedTonnes || 0} t`}</span>
                  </button>
                  {atUnit(r) && <span className="max-sm:hidden" title="Slabs go on sale once they are sent to distribution"><Badge>At the unit</Badge></span>}
                  {!pics(r) && !atUnit(r) && <span className="max-md:hidden"><Badge tone="warn">No photo</Badge></span>}
                  {ctx.money && (priceOf(r) ? <button type="button" disabled={!can} aria-pressed={told(r)} aria-label={told(r) ? `Hide the price of ${r.x.variety} ${no(r)}` : `Show the price of ${r.x.variety} ${no(r)}`} onClick={() => change(r, { price: !told(r) })} className={`btn btn-sm num shrink-0 ${told(r) ? "bg-accent-soft text-accent" : "btn-quiet text-ink-3"}`}>{told(r) ? <Eye size={14} /> : <EyeOff size={14} />}<span className={told(r) ? "" : "line-through"}>₹{nf(priceOf(r))}</span><span className="font-normal max-sm:hidden">{r.kind === "lot" ? "/ sq ft" : r.x.market?.per === "block" ? "/ block" : "/ tonne"}</span></button>
                    : <button type="button" disabled={!can} onClick={() => setOpen(r)} className="btn btn-quiet btn-sm shrink-0">Set price</button>)}
                  <button type="button" disabled={!can} aria-pressed={s} onClick={() => change(r, { show: !s })} className={`btn btn-sm shrink-0 ${s ? "bg-accent-soft text-accent" : "btn-quiet"}`}>{s ? <><Eye size={14} />On show</> : <><EyeOff size={14} />Hidden</>}</button>
                </li>
              );
            })}
          </ul>
        )}
      {list.length > 300 && <p className="mt-3 text-[0.88rem] text-ink-3">{`Showing the first 300 of ${list.length}. Search to find the rest.`}</p>}
      {open && <ItemForm ctx={ctx} r={rows.find((x) => x.kind === open.kind && x.x.id === open.x.id) ?? open} can={open.kind === "lot" ? canLot : canBlock} slug={live && ctx.mode === "cloud" && !m.info?.demo ? pg.slug : ""} onSave={(p) => { change(open, p); setOpen(null); ctx.say("Saved", "good"); }} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ItemForm({ ctx, r, can, slug, onSave, onClose }: { ctx: Ctx; r: Row; can: boolean; slug: string; onSave: (p: Partial<MarketItem>) => void; onClose: () => void }) {
  const m0 = r.x.market ?? {}, [m, setM] = useState<MarketItem>(m0), auto = COLOURS.find((c) => c.key === stoneLook(r.x.variety, r.x.stoneType).colour)?.label;
  return (
    <Drawer open title={r.x.variety} sub={r.kind === "lot" ? `Lot ${r.x.lotNo}` : `Block ${r.x.no}`} onClose={onClose} footer={<><button className="btn btn-primary" disabled={!can} onClick={() => onSave({ show: m.show, top: m.top, text: m.text?.trim(), colour: m.colour, price: m.price, rate: m.rate || undefined, per: r.kind === "block" && m.rate ? m.per ?? "tonne" : undefined })}>Save</button><button className="btn btn-quiet" onClick={onClose}>Cancel</button>{slug && <a className="btn btn-quiet btn-sm ml-auto" href={`/marketplace/pass?to=${slug}&p=${encodeURIComponent(`/${stonePath({ id: r.x.id, name: r.x.variety })}`)}`} target="_blank" rel="noreferrer"><ExternalLink size={14} />See it live</a>}</>}>
      <div className="space-y-4">
        {!!r.x.photos?.length && <div className="flex gap-2 overflow-x-auto">{r.x.photos.map((p, i) => <img key={i} src={fileSrc(p)} alt={`Photo ${i + 1}`} className="h-28 rounded-lg object-cover" />)}</div>}
        <button className="btn btn-quiet btn-sm" onClick={() => ctx.go("inventory", "gallery")}><ImagePlus size={14} />Add photos in the Gallery</button>
        <F label="On the marketplace"><Sel value={m.show === undefined ? "" : m.show ? "1" : "0"} onChange={(v) => setM({ ...m, show: v === "" ? undefined : v === "1" })} options={[{ v: "", l: "Follow my page's rule" }, { v: "1", l: "Always show" }, { v: "0", l: "Never show" }]} /></F>
        {ctx.money && <div className="grid gap-3 sm:grid-cols-2">
          <F label={r.kind === "lot" ? "Price for buyers, ₹ per sq ft" : "Price for buyers, ₹"} hint={r.kind === "lot" ? "Empty: the lot's list price" : "Your selling price"}><TextIn value={m.rate ? String(m.rate) : ""} onChange={(v) => setM({ ...m, rate: Number(v.replace(/[^\d.]/g, "")) || undefined })} placeholder={r.kind === "lot" && r.x.listRate ? String(r.x.listRate) : "0"} /></F>
          {r.kind === "block" && <F label="That price is"><Sel value={m.per ?? "tonne"} onChange={(v) => setM({ ...m, per: v as MarketItem["per"] })} options={[{ v: "tonne", l: "Per tonne" }, { v: "block", l: "For the whole block" }]} /></F>}
          <F label="Do buyers see it?"><Sel value={m.price === undefined ? "" : m.price ? "1" : "0"} onChange={(v) => setM({ ...m, price: v === "" ? undefined : v === "1" })} options={[{ v: "", l: "Follow my page's rule" }, { v: "1", l: "Always show the price" }, { v: "0", l: "Hide: buyers ask" }]} /></F>
        </div>}
        <Toggle on={!!m.top} onChange={(v) => setM({ ...m, top: v })} label="Show it first" hint="At the top of your page" />
        <F label="A line for buyers" hint="Only this is public. The lot's own note stays private."><Area rows={3} value={m.text ?? ""} onChange={(v) => setM({ ...m, text: v.slice(0, 240) })} placeholder="All slabs from one block, good for book-matching" /></F>
        <F label="Colour" hint="Buyers search by colour"><Sel value={m.colour ?? ""} onChange={(v) => setM({ ...m, colour: (v || undefined) as MarketItem["colour"] })} options={[{ v: "", l: `From its name (${auto})` }, ...COLOURS.map((c) => ({ v: c.key, l: c.label }))]} /></F>
      </div>
    </Drawer>
  );
}

// ─── Enquiries ───

const STATUS: { key: LeadStatus; label: string; tone: "info" | "plain" | "warn" | "good" | "neg" }[] = [{ key: "new", label: "New", tone: "info" }, { key: "talking", label: "Talking", tone: "warn" }, { key: "quoted", label: "Quoted", tone: "warn" }, { key: "won", label: "Won", tone: "good" }, { key: "lost", label: "Lost", tone: "plain" }];
const WANT: Record<string, string> = { price: "Wants the best price", visit: "Wants to visit", sample: "Wants a sample piece", hold: "Wants these slabs held", callback: "Wants a call back" };
const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 6e4); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 10080 ? `${Math.round(m / 1440)} d ago` : dmy(iso.slice(0, 10)); };
const ten = (v: string) => v.replace(/\D/g, "").replace(/^(?:91|0)(\d{10})$/, "$1");

/** Enquiries to try the section with: made from the sample stock, kept on this screen only. */
function samples(ctx: Ctx): Lead[] {
  const ls = ctx.root.lots.filter((l) => freeSqft(l) > 0 && l.slabs?.length), a = ls[0], b = ls[3] ?? ls[1], t = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
  const free = a ? a.slabs!.filter((s) => s.status === "stock" && !reservedMap(a).has(s.id)).slice(0, 4) : [];
  return [
    ...(a ? [{ id: "ex1", at: t(0.4), kind: "stone" as const, want: "hold", name: "Example: Ritu Mehta", phone: "90000 00001", email: "", city: "Jaipur", role: "Architect", message: "Living room floor for a client. Can you hold these till Saturday?", items: [{ id: a.id, kind: "slab" as const, name: a.variety, code: a.lotNo, slabIds: free.map((s) => s.id), slabs: free.length, sqft: Math.round(free.reduce((x, s) => x + s.sqft, 0)) }], status: "new" as const }] : []),
    ...(b ? [{ id: "ex2", at: t(20), kind: "stone" as const, want: "price", name: "Example: Sameer Khan", phone: "90000 00002", email: "", city: "Bengaluru", role: "Builder or contractor", message: "", items: [{ id: b.id, kind: "slab" as const, name: b.variety, code: b.lotNo }], status: "talking" as const }] : []),
    { id: "ex3", at: t(49), kind: "need" as const, want: "price", name: "Example: Homeowner", phone: "90000 00003", email: "", city: "Udaipur", role: "Homeowner", message: "Two bathrooms and a counter.", items: [], need: { stone: "White marble", use: "Bathroom", area: 260, budget: 180, by: "This month" }, status: "new" as const },
  ];
}

function Leads({ ctx, m }: { ctx: Ctx; m: MarketState }) {
  const demo = ctx.mode === "demo" || !!m.info?.demo, [ex, setEx] = useState<Lead[]>(() => (demo ? samples(ctx) : []));
  useEffect(() => { if (demo && !ex.length) setEx(samples(ctx)); }, [demo]); // eslint-disable-line react-hooks/exhaustive-deps
  const pg = usePageOf(ctx, m), mine = leadsFor(m.info?.leads ?? [], ctx.firm?.id), leads = demo ? [...ex, ...mine] : mine;
  const [f, setF] = useState<"open" | "won" | "all">("open"), [id, setId] = useState(""), [hold, setHold] = useState<{ lot: SlabLot; r: Reservation } | null>(null);
  const [quote, setQuote] = useState<{ q: Quote; edit: boolean } | null>(null);
  const can = ctx.edit("sales"), list = leads.filter((l) => (f === "all" ? true : f === "won" ? l.status === "won" : !["won", "lost"].includes(l.status)));
  const phone = typeof window !== "undefined" && window.innerWidth < 1024, l = list.find((x) => x.id === id) ?? (phone ? undefined : list[0]);
  const patch = async (x: Lead, p: Partial<Pick<Lead, "status" | "note" | "partyId">>) => {
    if (x.id.startsWith("ex")) { setEx((o) => o.map((q) => (q.id === x.id ? { ...q, ...p } : q))); return; }
    m.set((i) => ({ ...i, leads: i.leads.map((q) => (q.id === x.id ? { ...q, ...p } : q)) }));
    const r = await post({ action: "lead", id: x.id, ...p });
    if (!r.ok) { ctx.say(r.error ?? "Could not save. Try again.", "neg"); void m.reload(); }
  };
  const drop = async (x: Lead) => { if (x.id.startsWith("ex")) { setEx((o) => o.filter((q) => q.id !== x.id)); return; } m.set((i) => ({ ...i, leads: i.leads.filter((q) => q.id !== x.id) })); await post({ action: "lead-delete", id: x.id }); void m.reload(); };
  const party = (x: Lead) => ctx.root.parties.find((p) => p.kind === "customer" && (p.id === x.partyId || (ten(x.phone).length === 10 && (ten(p.phone) === ten(x.phone) || ten(p.whatsapp) === ten(x.phone)))));
  const addParty = (x: Lead): string => {
    const have = party(x);
    if (have) return have.id;
    const p = { ...emptyParty("customer"), id: uid(), company: x.name, name: x.name, phone: ten(x.phone), whatsapp: ten(x.phone), email: x.email, city: x.city, state: (ctx.firm ?? ctx.root.settings).state || "08", notes: `From the marketplace, ${dmy(x.at.slice(0, 10))}${x.role ? `. ${x.role}` : ""}`, createdAt: today() };
    ctx.update((d) => { d.parties.push(p); });
    void patch(x, { partyId: p.id });
    ctx.say(`${p.company} added to customers`, "good");
    return p.id;
  };
  const quoteOf = (x: Lead) => [...(ctx.root.quotes ?? [])].reverse().find((q) => q.leadId === x.id);
  const openQuote = (x: Lead) => { const have = quoteOf(x); setQuote(have ? { q: have, edit: false } : { q: quoteFromLead(ctx.root, { ...x, name: x.name.replace(/^Example: /, "") }), edit: true }); };
  // One reservation per customer per lot: slabs asked for now join what they already hold there.
  const startHold = (x: Lead, lot: SlabLot, slabIds: string[]) => {
    const customerId = addParty(x), have = reserveOf(lot, customerId);
    setHold({ lot, r: have ? { ...have, slabIds: [...new Set([...have.slabIds, ...slabIds])] } : { id: uid(), customerId, slabIds, on: today(), till: addDays(today(), RESERVE_DAYS), rate: lot.listRate || 0, note: "From the marketplace" } });
  };
  if (!demo && !m.info) return m.err ? <Note tone="warn">{m.err}</Note> : <p className="py-10 text-center text-ink-3">Loading enquiries…</p>;
  if (!leads.length) return <Empty title="No enquiries yet" action={pg.live ? <a className="btn btn-primary" href={`https://wa.me/?text=${encodeURIComponent(`See our stone in stock now: ${publicUrl(pg.slug)}`)}`} target="_blank" rel="noreferrer"><Share2 size={15} />Share my page</a> : <button className="btn btn-primary" onClick={() => ctx.go("market", "page")}>Set up my page</button>}>When a buyer asks about your stone, it lands here with the slabs they picked and their number. You also get an email.</Empty>;

  const card = l && (
    <div className="rounded-2xl bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-3"><div className="min-w-0 flex-1"><h2 className="text-[1.3rem] font-semibold tracking-tight">{l.name}</h2><p className="text-ink-2">{[l.role, l.city, ago(l.at)].filter(Boolean).join(" · ")}</p></div>
        <div className="flex flex-wrap gap-2"><a className="btn btn-primary btn-sm" target="_blank" rel="noreferrer" href={`https://wa.me/${ten(l.phone).length === 10 ? `91${ten(l.phone)}` : l.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello ${l.name.replace(/^Example: /, "")}, this is ${pg.set.name || pg.d.settings.company}. Thank you for asking about ${l.items.length ? l.items.map((i) => `${i.name}${i.code ? ` (${i.code})` : ""}`).join(", ") : l.need?.stone || "our stone"} on the SankhyaOS marketplace.`)}`} onClick={() => { if (l.status === "new" && can) void patch(l, { status: "talking" }); }}><WhatsAppIcon size={15} />Reply on WhatsApp</a><a className="btn btn-quiet btn-sm" href={`tel:${l.phone.replace(/[^\d+]/g, "")}`}><Phone size={14} />Call</a></div></div>
      <p className="mt-4 font-medium">{l.kind === "need" ? "Needs stone for a job" : WANT[l.want] ?? WANT.price}</p>
      {l.need && <dl className="mt-3 grid grid-cols-2 gap-3 text-[0.92rem] sm:grid-cols-3">{([["Stone", l.need.stone], ["For", l.need.use], ["Area", l.need.area ? `${nf(l.need.area)} sq ft` : ""], ["Budget", l.need.budget ? `₹${nf(l.need.budget)} per sq ft` : ""], ["Needed by", l.need.by]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-ink-3">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>}
      {l.items.length > 0 && <ul className="mt-3 divide-y divide-surface-2 rounded-xl bg-ground/60 px-4">{l.items.map((i) => {
        const lot = i.kind === "slab" ? ctx.root.lots.find((x) => x.id === i.id) : undefined, res = lot ? reservedMap(lot) : undefined;
        const buyer = party(l)?.id, theirs = lot && i.slabIds ? i.slabIds.filter((s) => buyer && res!.get(s)?.customerId === buyer).length : 0;
        const left = lot && i.slabIds ? i.slabIds.filter((s) => lot.slabs?.some((q) => q.id === s && q.status === "stock") && !res!.has(s)) : [], b = i.kind === "block" ? ctx.root.blocks.find((x) => x.id === i.id) : undefined;
        const nos = lot && i.slabIds ? (lot.slabs ?? []).filter((q) => i.slabIds!.includes(q.id)).map((q) => q.no) : [];
        return <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"><div className="min-w-0 flex-1"><div className="font-medium">{i.name} <span className="font-normal text-ink-3">{i.kind === "block" ? `Block ${i.code}` : `Lot ${i.code}`}</span></div>
          <div className="num text-[0.86rem] text-ink-2">{i.slabs ? `${i.slabs} slabs, ${nf(i.sqft ?? 0)} sq ft` : i.sqft ? `${nf(i.sqft)} sq ft` : "No slabs picked"}{nos.length > 0 && <span className="text-ink-3">{` · ${nos.slice(0, 8).join(", ")}${nos.length > 8 ? "…" : ""}`}</span>}</div>
          {i.kind === "slab" && theirs > 0 && theirs === i.slabIds!.length ? <div className="text-[0.84rem] text-accent">Reserved for this buyer</div> : i.kind === "slab" && <div className={`text-[0.84rem] ${lot && freeSqft(lot) > 0 && (!i.slabIds || left.length === i.slabIds.length) ? "text-accent" : "text-warn"}`}>{!lot || freeSqft(lot) <= 0 ? "Sold out now" : i.slabIds ? (left.length === i.slabIds.length ? "All still free" : `${left.length} of ${i.slabIds.length} still free`) : `${nf(freeSqft(lot))} sq ft free now`}</div>}
          {b && !inStock(b) && <div className="text-[0.84rem] text-warn">No longer in stock</div>}</div>
          {lot && can && ctx.edit("stock") && freeSqft(lot) > 0 && !(theirs > 0 && theirs === i.slabIds!.length) && <button className="btn btn-quiet btn-sm" onClick={() => startHold(l, lot, left)}>{left.length ? `Reserve these ${left.length}` : "Reserve slabs"}</button>}
        </li>; })}</ul>}
      {l.message && <p className="mt-4 whitespace-pre-line rounded-xl bg-ground/60 px-4 py-3">{l.message}</p>}
      <p className="mt-4 text-[0.92rem] text-ink-2"><span className="num">{l.phone}</span>{l.email && <> · {l.email}</>}</p>
      <div className="mt-5 flex flex-wrap gap-2 border-t border-surface-2 pt-5">
        {can && (party(l) ? <span className="inline-flex items-center gap-1.5 text-[0.9rem] text-accent"><Check size={15} />In your customers</span> : <button className="btn btn-quiet btn-sm" onClick={() => addParty(l)}><UserPlus size={14} />Add to customers</button>)}
        {can && ctx.money && (() => { const q = quoteOf(l), inv = q?.saleId && ctx.root.sales.some((s) => s.id === q.saleId); return <>
          {!q && <button className="btn btn-primary btn-sm" onClick={() => openQuote(l)}><FileText size={14} />Make quotation</button>}
          {inv ? <button className="btn btn-quiet btn-sm" onClick={() => ctx.go("sales", `inv:${q!.saleId}`)}><ReceiptText size={14} />Open invoice</button> : <button className="btn btn-quiet btn-sm" onClick={() => { if (q) { ctx.go("sales", `fromquote:${q.id}`); return; } addParty(l); ctx.go("sales", "new"); }}><ReceiptText size={14} />Make invoice</button>}
        </>; })()}
        {ctx.admin && <button className="btn btn-quiet btn-sm ml-auto !text-neg" onClick={() => void drop(l)}><Trash2 size={14} />Delete</button>}
      </div>
      {ctx.money && quoteOf(l) && (() => { const q = quoteOf(l)!; return <button type="button" onClick={() => openQuote(l)} className="focusable mt-4 flex w-full flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-accent-soft px-4 py-3 text-left"><FileText size={17} className="text-accent" /><span className="font-medium">{`Quotation ${q.no}`}</span><span className="num text-ink-2">{`${rs(Math.round(quoteTotals(ctx.root, q).total))} · till ${dmy(q.till)}`}</span><span className="ml-auto"><QuoteBadge q={q} /></span></button>; })()}
      <div className="mt-5"><div className="mb-1.5 text-[0.82rem] font-medium text-ink-2">Where it stands</div><div className="flex flex-wrap gap-1.5">{STATUS.map((s) => <button key={s.key} type="button" className="chip" disabled={!can} data-on={l.status === s.key} aria-pressed={l.status === s.key} onClick={() => void patch(l, { status: s.key })}>{s.label}</button>)}</div></div>
      <LeadNote key={l.id} l={l} can={can} onSave={(note) => void patch(l, { note })} />
    </div>
  );
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3"><Seg value={f} onChange={(v) => { setF(v); setId(""); }} tabs={[{ key: "open", label: "Open", count: leads.filter((x) => !["won", "lost"].includes(x.status)).length }, { key: "won", label: "Won", count: leads.filter((x) => x.status === "won").length }, { key: "all", label: "All", count: leads.length }]} />{demo && <span className="text-[0.88rem] text-ink-3">Example enquiries, to try it</span>}</div>
      {!list.length ? <Empty title="Nothing here">Enquiries with this status show here.</Empty> : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <ul className="divide-y divide-surface-2 overflow-hidden rounded-2xl bg-surface">{list.map((x) => { const s = STATUS.find((q) => q.key === x.status)!; return (
            <li key={x.id}><button type="button" onClick={() => setId(x.id)} aria-current={x.id === l?.id} className={`focusable flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${x.id === l?.id ? "bg-accent-soft" : "hover:bg-surface-2"}`}>
              <MessageSquareText size={17} className={`mt-1 shrink-0 ${x.status === "new" ? "text-accent" : "text-ink-3"}`} /><span className="min-w-0 flex-1"><span className={`block truncate ${x.status === "new" ? "font-semibold" : "font-medium"}`}>{x.name}</span><span className="block truncate text-[0.86rem] text-ink-2">{x.items.length ? x.items.map((i) => i.name).join(", ") : x.need?.stone || "Your company"}{x.items[0]?.slabs ? `, ${x.items[0].slabs} slabs` : ""}</span><span className="block text-[0.8rem] text-ink-3">{[x.city, ago(x.at)].filter(Boolean).join(" · ")}</span></span><Badge tone={s.tone}>{s.label}</Badge>
            </button></li>); })}</ul>
          <div className="max-lg:hidden">{card}</div>
          {phone && l && <Drawer open title="Enquiry" onClose={() => setId("")}>{card}</Drawer>}
        </div>
      )}
      {quote?.edit && <QuoteForm ctx={ctx} initial={quote.q} onClose={() => setQuote(null)} onSaved={(q) => setQuote({ q, edit: false })} />}
      {quote && !quote.edit && (() => { const q = (ctx.root.quotes ?? []).find((x) => x.id === quote.q.id) ?? quote.q; return <QuoteView ctx={ctx} quote={q} onClose={() => setQuote(null)} onEdit={() => setQuote({ q, edit: true })} onInvoice={() => { setQuote(null); ctx.go("sales", `fromquote:${q.id}`); }} onSent={() => { const x = leads.find((y) => y.id === q.leadId); if (x && !["won", "quoted"].includes(x.status)) void patch(x, { status: "quoted" }); }} />; })()}
      {hold && <ReserveForm ctx={ctx} lot={ctx.root.lots.find((x) => x.id === hold.lot.id) ?? hold.lot} initial={hold.r} onClose={() => setHold(null)} />}
    </div>
  );
}

function LeadNote({ l, can, onSave }: { l: Lead; can: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(l.note ?? "");
  return <div className="mt-4"><F label="Your note"><Area value={v} onChange={setV} placeholder="Rate quoted, follow up on Monday" /></F>{can && v !== (l.note ?? "") && <button className="btn btn-quiet btn-sm mt-2" onClick={() => onSave(v)}>Save note</button>}</div>;
}
