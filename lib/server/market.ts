import { MARKET_NAME } from "@/lib/market/open";
// The marketplace, server side. A company is listed when three things hold: its address is claimed (k_config
// "market:<slug>" = its id), its own switch is on (settings.market.on), and its account is not locked.
// Stock is read from the company's own records each time and kept for a few seconds, never stored a second time.
import { randomUUID } from "node:crypto";
import { rpc } from "./db";
import { config } from "./config";
import { sendUpdate } from "./mail";
import { infoOf, isDemoRow, type InstallRow } from "./license";
import { comboOfNotes, stateOf, usable } from "@/lib/license";
import { SITE_URL } from "@/lib/site";
import { seed } from "@/lib/stone/seed";
import { addDemoPhotos } from "@/lib/stone/demophotos";
import type { Block, SlabLot, StoneSettings } from "@/lib/stone/types";
import { brief, blockListing, listingsOf, lotListing, marketOf, onShow, yardOf, type StockIn } from "@/lib/market/project";
import { knownStone, texUrl } from "@/lib/market/stones";
import type { Lead, Listing, ListingFull, MarketStats, Yard } from "@/lib/market/types";

const STOCK_TTL = 4_000; // a sale shows within this many ms, plus the page's own refresh
const DIR_TTL = 20_000;
const LOCK_TTL = 10 * 60_000;
export const SAMPLE_SLUG = "sample-yard";
/** The sample company steps aside once this many real listings are on the marketplace. */
export const SAMPLE_UNTIL = 12;
const LEADS = "mktLeads", STATS = "mktStats";
type Stored = Record<string, { data: unknown; version: number } | undefined>;

// ─── Who is listed ───

type Dir = { yards: Map<string, string>; hidden: Set<string>; demo: string };
let dir: { at: number; v: Promise<Dir> } | null = null;
let lastDir: Dir | null = null; // used when the database does not answer
/** Preview builds have no database key: they show the sample company only. */
const NO_DB = process.env.VERCEL_ENV === "preview" && !process.env.K360_SECRET && process.env.K360_LOCAL !== "1";
export const freshDirectory = () => { dir = null; };

function directory(): Promise<Dir> {
  if (dir && Date.now() - dir.at < DIR_TTL) return dir.v;
  if (NO_DB) return Promise.resolve({ yards: new Map(), hidden: new Set(), demo: "" });
  const v = (async () => {
    const c = (await rpc<Record<string, string> | null>("k_config_get", {})) ?? {};
    const yards = new Map<string, string>(), hidden = new Set<string>();
    for (const [k, x] of Object.entries(c)) {
      if (k.startsWith("market:") && x) yards.set(k.slice(7), x);
      if (k.startsWith("mkthide:") && x) hidden.add(k.slice(8));
    }
    return (lastDir = { yards, hidden, demo: c.mkt_demo_org ?? "" });
  })().catch((e) => { dir = null; if (lastDir) return lastDir; throw e; });
  dir = { at: Date.now(), v };
  return v;
}

/** Gives a company its address, dropping the one it had. Returns false when another company has it. */
export async function claimSlug(org: string, slug: string): Promise<boolean> {
  freshDirectory();
  const d = await directory();
  const has = d.yards.get(slug);
  if (has && has !== org) return false;
  if (!has) await rpc("k_admin_config_set", { p_key: `market:${slug}`, p_value: org });
  for (const [k, o] of d.yards) if (o === org && k !== slug) await rpc("k_admin_config_set", { p_key: `market:${k}`, p_value: "" });
  freshDirectory();
  return true;
}
export async function slugOf(org: string): Promise<string> {
  for (const [k, o] of (await directory()).yards) if (o === org) return k;
  return "";
}
export async function hideYard(org: string, hide: boolean) {
  await rpc("k_admin_config_set", { p_key: `mkthide:${org}`, p_value: hide ? new Date().toISOString() : "" });
  freshDirectory();
  stock.delete(org);
}
export const isHidden = async (org: string) => (await directory()).hidden.has(org);

const locks = new Map<string, { at: number; locked: boolean }>();
/** A locked account cannot keep its stock up to date, so its page comes down until it is renewed. */
async function locked(org: string) {
  const c = locks.get(org);
  if (c && Date.now() - c.at < (c.locked ? 60_000 : LOCK_TTL)) return c.locked;
  let v = false;
  try {
    const row = await rpc<InstallRow | null>("k_install_peek", { p_org: org });
    if (row?.id) v = !isDemoRow(row) && !usable(stateOf({ ...infoOf(row), combo: comboOfNotes(row.notes) ?? (await config()).combo[row.id] ?? null }, Date.now()));
  } catch { /* licence not readable just now: leave the page up */ }
  locks.set(org, { at: Date.now(), locked: v });
  return v;
}

// ─── Stock, straight from the company's records ───

const stock = new Map<string, { at: number; v: Promise<StockIn> }>();
const lastStock = new Map<string, { at: number; v: StockIn }>(); // stands in for up to 5 minutes when a read fails, so stock does not look sold out
async function readStock(org: string): Promise<StockIn> {
  const c = stock.get(org);
  if (c && Date.now() - c.at < STOCK_TTL) return c.v;
  const v = rpc<Stored>("k_data_get", { p_org: org, p_sections: ["settings", "lots", "blocks"] }).then((g) => ({
    settings: (g?.settings?.data ?? {}) as StoneSettings,
    lots: (Array.isArray(g?.lots?.data) ? g.lots.data : []) as SlabLot[],
    blocks: (Array.isArray(g?.blocks?.data) ? g.blocks.data : []) as Block[],
  })).then((x) => { lastStock.set(org, { at: Date.now(), v: x }); return x; }, (e) => {
    stock.delete(org);
    const old = lastStock.get(org);
    if (old && Date.now() - old.at < 5 * 60_000) return old.v;
    throw e;
  });
  stock.set(org, { at: Date.now(), v });
  return v;
}
/** Called after a company saves on this server, so its next view is worked out afresh. */
export const freshStock = (org: string) => { stock.delete(org); };

export type YardStock = { org: string; yard: Yard; list: ListingFull[]; data: StockIn; leadEmail: string };

export async function loadYard(slug: string): Promise<YardStock | null> {
  if (slug === SAMPLE_SLUG) return sampleYard();
  let d = await directory();
  // A page opened a moment ago through another server: look again before saying it does not exist.
  if (!d.yards.has(slug) && Date.now() - (dir?.at ?? 0) > 3000) { freshDirectory(); d = await directory(); }
  const org = d.yards.get(slug);
  if (!org || d.hidden.has(org)) return null;
  const data = await readStock(org);
  const m = marketOf(data.settings);
  if (!m.on || (await locked(org))) return null;
  const list = listingsOf({ slug }, data);
  return { org, yard: yardOf({ slug }, data, list), list, data, leadEmail: m.email ?? "" };
}

// ─── The sample company: the shared demo account, always marked as a sample ───

let demoOrg = "", demoLooked = 0;
async function findDemoOrg(): Promise<string> {
  if (demoOrg || Date.now() - demoLooked < 5 * 60_000) return demoOrg; // not found: look again in 5 minutes
  const d = await directory().catch(() => null);
  if (!d || NO_DB) return "";
  if (d.demo) return (demoOrg = d.demo);
  let id = "";
  try { id = (await rpc<InstallRow[]>("k_admin_installs", {})).find(isDemoRow)?.org_id ?? ""; } catch (e) { console.error("market sample: installs", e instanceof Error ? e.message : e); return ""; }
  demoLooked = Date.now();
  if (!id) console.warn("market sample: no demo account found, using its starting stock");
  if (id) await rpc("k_admin_config_set", { p_key: "mkt_demo_org", p_value: id }).catch(() => {});
  return (demoOrg = id);
}
/**
 * Anyone with the demo login can type in the demo account, so only what we wrote ourselves is shown from it: stones we
 * know by name, their live quantities, and our own pictures. Never text, prices or photos typed or uploaded there.
 */
async function sampleYard(): Promise<YardStock> {
  const org = await findDemoOrg();
  let d: StockIn | null = null;
  if (org) try { d = await readStock(org); } catch (e) { console.error("market sample: stock", e instanceof Error ? e.message : e); }
  // No demo account to read: the starting stock of the demo stands in, and the page does not call it live.
  const live = !!d?.lots.length;
  if (!d?.lots.length) { const x = seed(); addDemoPhotos(x); d = { settings: x.settings, lots: x.lots, blocks: x.blocks }; }
  const safe = <T extends SlabLot | Block>(xs: T[]) => xs.filter((x) => typeof x.variety === "string" && x.variety.length < 40 && /^[\w .-]+$/.test(x.variety) && knownStone(x.variety))
    .map((x) => ({ ...x, aliases: undefined, market: undefined, photos: (x.photos ?? []).filter((p) => /^\/demo-photos\//.test(p)), ...("slabs" in x ? { slabs: (x as SlabLot).slabs?.map((q) => ({ ...q, photos: undefined })) } : {}) }));
  const data: StockIn = {
    settings: { company: "SankhyaOS sample company", city: "Kishangarh", firms: [], market: {
      on: true, rates: true, tagline: "Sample stock, so you can try the marketplace", since: "",
      about: live ? "This is not a real seller. It shows how a company's page looks and how its stock stays live: the figures come from the SankhyaOS demo account, and change when someone bills or adds stock there."
        : "This is not a real seller. It shows how a company's page looks. On a real page the figures come from the company's own SankhyaOS stock and change when it bills or adds stock.",
      works: ["Makrana Albeta", "Agariya White", "Carrara White", "Udaipur Green", "Jalore Rosy Pink"], services: ["Cutting to size", "Delivery across India"],
      cover: texUrl("statuario"),
    } } as unknown as StoneSettings,
    lots: safe(d.lots), blocks: safe(d.blocks),
  };
  const o = { slug: SAMPLE_SLUG, sample: true };
  // The drawn stone first: several demo photos show the same rock.
  const list = listingsOf(o, data).map((x) => ({ ...x, code: /^[\w./-]{1,20}$/.test(x.code) ? x.code : "", photos: x.kind === "slab" ? [texUrl(x.tex)] : x.photos }));
  return { org: "", yard: { ...yardOf(o, data, list), phone: "", whatsapp: "", address: "" }, list, data, leadEmail: "" };
}

export type Market = { yards: Yard[]; listings: Listing[]; at: number; /** companies whose stock could not be read just now */ failed?: string[] };
export async function loadMarket(): Promise<Market> {
  const d = await directory(), failed: string[] = [];
  const real = (await Promise.all([...d.yards.keys()].map((slug) => loadYard(slug).catch((e) => { console.error("market yard", slug, e instanceof Error ? e.message : e); failed.push(slug); return null; })))).filter((x): x is YardStock => !!x);
  const listings = real.flatMap((y) => y.list.map(brief));
  const all = listings.length < SAMPLE_UNTIL ? [...real, await sampleYard()] : real;
  const yards = all.map((y) => y.yard);
  return { yards, listings: all.flatMap((y) => y.list.map(brief)), at: Date.now(), failed };
}

/** One listing by its id, also when it has just sold out, so a shared link still says what happened. */
export async function loadListing(slug: string, id: string): Promise<{ y: YardStock; x: ListingFull } | null> {
  const y = await loadYard(slug);
  if (!y) return null;
  const x = y.list.find((q) => q.id === id);
  if (x) return { y, x };
  if (y.yard.sample) return null;
  const m = marketOf(y.data.settings);
  const lot = y.data.lots.find((l) => l.id === id);
  if (lot && onShow(m.slabs, lot)) return { y, x: { ...lotListing({ slug }, y.data, lot), sold: true } };
  const b = y.data.blocks.find((q) => q.id === id);
  if (b && onShow(m.blocks, b)) return { y, x: { ...blockListing({ slug }, y.data, b), sold: true } };
  return null;
}

/** May this stored file be seen by everyone? Only photos of the page and of stock that is on it. */
export async function publicFile(slug: string, id: string): Promise<{ mime: string; data: string } | null> {
  if (slug === SAMPLE_SLUG) return null;
  const y = await loadYard(slug);
  if (!y) return null;
  const url = `/api/market/img/${slug}/${id}`;
  const ok = [y.yard.logo, y.yard.cover, ...y.yard.photos].includes(url) || y.list.some((x) => x.photos.includes(url) || x.items.some((q) => q.photo === url));
  if (!ok) return null;
  const f = await rpc<{ mime: string; data: string } | null>("k_file_get", { p_org: y.org, p_id: id });
  return f && /^image\/(jpe?g|png|webp|avif|gif)$/i.test(f.mime) ? f : null;
}

// ─── Enquiries and visits: two small sections of the company's own data ───

/** Reads a section, changes it, and saves it only if nobody else did meanwhile. Tries again when they did. */
async function change<T>(org: string, section: string, empty: T, fn: (v: T) => T | null, tries = 5): Promise<T | null> {
  for (let i = 0; i < tries; i++) {
    const g = await rpc<Stored>("k_data_get", { p_org: org, p_sections: [section] });
    const cur = g?.[section];
    const next = fn(structuredClone((cur?.data as T) ?? empty));
    if (next === null) return null;
    const r = await rpc<{ ok: boolean }>("k_data_put_many", { p_org: org, p_user: null, p_items: [{ section, data: next, base: cur?.version ?? 0 }] });
    if (r?.ok) return next;
    await new Promise((f) => setTimeout(f, 60 + Math.random() * 160));
  }
  throw new Error(`could not save ${section}`);
}

export async function leadsOf(org: string): Promise<{ leads: Lead[]; stats: MarketStats }> {
  const g = await rpc<Stored>("k_data_get", { p_org: org, p_sections: [LEADS, STATS] });
  return { leads: Array.isArray(g?.[LEADS]?.data) ? (g[LEADS].data as Lead[]) : [], stats: (g?.[STATS]?.data ?? {}) as MarketStats };
}
export async function addLead(org: string, lead: Omit<Lead, "id" | "at" | "status">): Promise<Lead> {
  const full: Lead = { ...lead, id: randomUUID(), at: new Date().toISOString(), status: "new" };
  await change<Lead[]>(org, LEADS, [], (xs) => [full, ...(Array.isArray(xs) ? xs : [])].slice(0, 1000));
  return full;
}
export const patchLead = (org: string, id: string, p: Partial<Pick<Lead, "status" | "note" | "partyId">>) =>
  change<Lead[]>(org, LEADS, [], (xs) => { const l = xs.find((x) => x.id === id); if (!l) return null; Object.assign(l, p); return xs; });
export const removeLead = (org: string, id: string) => change<Lead[]>(org, LEADS, [], (xs) => xs.filter((x) => x.id !== id));

export async function countHit(org: string, what: "v" | "w" | "e", listing = "") {
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  await change<MarketStats>(org, STATS, {}, (s) => {
    const d = (s[day] ??= {});
    d[what] = (d[what] ?? 0) + 1;
    if (what === "v" && listing && Object.keys(d.l ?? {}).length < 500) { d.l ??= {}; d.l[listing] = (d.l[listing] ?? 0) + 1; }
    const days = Object.keys(s).sort();
    for (const k of days.slice(0, Math.max(0, days.length - 90))) delete s[k];
    return s;
  }, 3).catch(() => null);
}

const WANT: Record<string, string> = { price: "Price", visit: "Visit to see it", sample: "Sample piece", hold: "Hold these slabs", callback: "Call back" };
export const wantLabel = (w: string) => WANT[w] ?? "Price";
const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Tells the company about an enquiry: to the email on its page, else to the owner. */
export async function mailLead(org: string, email: string, company: string, l: Lead) {
  let to = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "";
  if (!to) {
    const us = await rpc<{ login: string; isOwner: boolean }[]>("k_users_list", { p_org: org }).catch(() => []);
    to = us?.find((u) => u.isOwner && u.login.includes("@"))?.login ?? "";
  }
  if (!to) return false;
  const stone = l.items.map((i) => `${i.name}${i.code ? ` (${i.kind === "block" ? "block" : "lot"} ${i.code})` : ""}${i.slabs ? `, ${i.slabs} slab${i.slabs === 1 ? "" : "s"}` : ""}${i.sqft ? `, ${Math.round(i.sqft)} sq ft` : ""}`).join("; ");
  const rows: [string, string][] = [["Name", l.name], ["Mobile", l.phone], ["Email", l.email], ["City", l.city], ["Buyer", l.role], ["Wants", l.kind === "need" ? "Stone for a job" : wantLabel(l.want)], ["Stone", stone || (l.need?.stone ?? "")], ["For", l.need?.use ?? ""], ["Area", l.need?.area ? `${l.need.area} sq ft` : ""], ["Budget", l.need?.budget ? `₹${l.need.budget} per sq ft` : ""], ["Needed by", l.need?.by ?? ""], ["Message", l.message]];
  const on = rows.filter(([, v]) => v);
  const url = `${SITE_URL}/marketplace/manage?t=leads`;
  const subject = l.kind === "need" ? `Marketplace: ${l.name} needs ${l.need?.stone || "stone"}` : `Marketplace: ${l.name} asked about ${l.items[0]?.name ?? company}`;
  const text = `${l.name} sent an enquiry to ${company} from ${MARKET_NAME}.\n\n${on.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nReply to them directly, or open your enquiries: ${url}`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:28px 22px;color:#1b1d1c"><div style="font-weight:700;font-size:18px">Sankhya OS</div>
<h1 style="font-size:20px;margin:22px 0 14px;line-height:1.25">${esc(subject.replace(/^Marketplace: /, ""))}</h1><table style="border-collapse:collapse;font-size:15px">${on.map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#7f837f;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:6px 0">${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>
<a href="${url}" style="display:inline-block;margin-top:22px;background:#0d6b4e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Open your enquiries</a></div>`;
  return (await sendUpdate(to, { subject, text, html })).ok;
}

/** Companies whose stock fits what a buyer asked for, best first. */
export function matchNeed(m: Market, need: { stone: string; area: number }): string[] {
  const words = need.stone.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !["marble", "granite", "stone", "slab", "slabs", "for", "the", "and", "with"].includes(w));
  const kind = /granite/i.test(need.stone) ? "granite" : /marble/i.test(need.stone) ? "marble" : "";
  const score = new Map<string, number>();
  for (const x of m.listings) {
    if (x.sample || x.kind !== "slab") continue;
    const hay = `${x.name} ${x.aliases.join(" ")} ${x.colour} ${x.material}`.toLowerCase();
    const hits = words.filter((w) => hay.includes(w)).length;
    const pts = hits * 4 + (kind && x.material === kind ? 1 : 0);
    if (!pts || (words.length > 0 && !hits)) continue;
    score.set(x.yard, Math.max(score.get(x.yard) ?? 0, pts + (need.area > 0 && x.sqft >= need.area ? 2 : 0)));
  }
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
}

/** For /admin → Marketplace: every company that has an address, on or off, and how many enquiries it got. */
export async function adminYards() {
  freshDirectory();
  const d = await directory();
  return Promise.all([...d.yards].map(async ([slug, org]) => {
    const [y, x, s] = await Promise.all([d.hidden.has(org) ? null : loadYard(slug).catch(() => null), leadsOf(org).catch(() => null), readStock(org).catch(() => null)]);
    const views = Object.entries(x?.stats ?? {}).sort(([a], [b]) => b.localeCompare(a)).slice(0, 30).reduce((a, [, v]) => a + (v.v ?? 0), 0);
    return { org, slug, name: marketOf(s?.settings).name || s?.settings.company || slug, city: marketOf(s?.settings).city || s?.settings.city || "", hidden: d.hidden.has(org), on: !!marketOf(s?.settings).on, live: !!y, lots: y?.yard.lots ?? 0, blocks: y?.yard.blocks ?? 0, sqft: y?.yard.sqft ?? 0, leads: x?.leads.length ?? 0, won: x?.leads.filter((l) => l.status === "won").length ?? 0, views };
  }));
}
