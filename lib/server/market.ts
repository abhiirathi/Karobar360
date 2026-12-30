import { MARKET_NAME } from "@/lib/market/open";
// The marketplace, server side. A company's own site is open when three things hold: it has an address (the
// address book below), its own switch is on (settings.market.on), and its account is not locked. Its stock is on the
// shared marketplace too unless it opted out (settings.market.listed === false).
// Stock is read from the company's own records each time and kept for a few seconds, never stored a second time.
import { randomUUID } from "node:crypto";
import { rpc } from "./db";
import { config } from "./config";
import { demoSession } from "./demo";
import { sendUpdate } from "./mail";
import { infoOf, isDemoRow, type InstallRow } from "./license";
import { comboOfNotes, stateOf, usable } from "@/lib/license";
import { SITE_URL } from "@/lib/site";
import { seed } from "@/lib/stone/seed";
import { addDemoPhotos } from "@/lib/stone/demophotos";
import { orderedFirms } from "@/lib/stone/firms";
import type { Block, SlabLot, StoneSettings } from "@/lib/stone/types";
import { brief, blockListing, listingsOf, lotListing, marketOf, onShow, slugify, validSlug, yardOf, type StockIn } from "@/lib/market/project";
import { knownStone, texUrl } from "@/lib/market/stones";
import { isCode, maskListing, maskName, maskSlabs, maskYard } from "@/lib/market/mask";
import { meant, wordsOf } from "@/lib/market/search";
import { fingerprint } from "./sign";
import { inMarket, ownStock, pageFirm, pageSettings, setPageSettings, stockOf } from "@/lib/market/firm";
import { alertNumbers, leadAlert } from "@/lib/market/alert";
import { sendLeadAlert } from "./whatsapp";
import { allowAttempt } from "./license";
import type { Lead, Listing, ListingFull, MarketStats, OwnStock, PageState, Yard } from "@/lib/market/types";

const STOCK_TTL = 4_000; // a sale shows within this many ms, plus the page's own refresh
const DIR_TTL = 20_000;
const LOCK_TTL = 10 * 60_000;
export const SAMPLE_SLUG = "sample-yard";
/** The sample company steps aside once this many real listings are on the marketplace. */
export const SAMPLE_UNTIL = 12;
const LEADS = "mktLeads", STATS = "mktStats";
type Stored = Record<string, { data: unknown; version: number } | undefined>;

// ─── Who is listed ───

// The address book is one record, "mktBook", kept with the shared demo account: the only account that is always there.
// (k_config is not used for it: the live database quietly ignores a key it does not know.) Nothing outside this file
// reads or writes it, and the demo login cannot reach it: the data API only passes the sections in lib/stone/perm.ts.
type Ref = { org: string; firm: string };
type Book = { yards?: Record<string, Ref>; hidden?: Record<string, string>; /** addresses a firm had before: they lead to the one it has now */ old?: Record<string, Ref & { at: string }> };
type Dir = { yards: Map<string, Ref>; hidden: Set<string>; old: Map<string, Ref> };
const OLD_KEPT = 5; // a firm's, newest first
const BOOK = "mktBook";
let dir: { at: number; v: Promise<Dir> } | null = null;
let lastDir: Dir | null = null; // used when the database does not answer
/** Preview builds have no database key: they show the sample company only. */
const NO_DB = process.env.VERCEL_ENV === "preview" && !process.env.K360_SECRET && process.env.K360_LOCAL !== "1";
export const freshDirectory = () => { dir = null; };

let home: Promise<string> | null = null;
/** The demo account's id. It is made on its first sign-in; if nobody has done that yet, it is made here. */
function homeOrg(): Promise<string> {
  return (home ??= (async () => {
    const find = async () => (await rpc<InstallRow[]>("k_admin_installs", {})).find(isDemoRow)?.org_id ?? "";
    let id = await find();
    if (!id) { const r = await demoSession(); id = "user" in r ? r.user.orgId : await find(); }
    if (!id) throw new Error("no account to keep the address book in");
    return id;
  })().catch((e) => { home = null; throw e; }));
}
const dirOf = (b: Book | null | undefined): Dir => ({ yards: new Map(Object.entries(b?.yards ?? {})), hidden: new Set(Object.keys(b?.hidden ?? {})), old: new Map(Object.entries(b?.old ?? {})) });
function directory(): Promise<Dir> {
  if (dir && Date.now() - dir.at < DIR_TTL) return dir.v;
  if (NO_DB) return Promise.resolve(dirOf(null));
  const v = (async () => {
    const g = await rpc<Stored>("k_data_get", { p_org: await homeOrg(), p_sections: [BOOK] });
    return (lastDir = dirOf(g?.[BOOK]?.data as Book | null));
  })().catch((e) => { dir = null; if (lastDir) return lastDir; throw e; });
  dir = { at: Date.now(), v };
  return v;
}
const editBook = async (fn: (b: Book) => Book | null) => { const r = await change<Book>(await homeOrg(), BOOK, {}, fn, 8); freshDirectory(); return r; };

/** What stands for a firm's page on the marketplace, where buyers do not see whose stone it is (lib/market/mask.ts). */
function codeOf(r: Ref): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  return `s_${[...fingerprint("mkcode", `${r.org}|${r.firm}`).subarray(0, 8)].map((b) => abc[b % abc.length]).join("")}`;
}
/** The address behind a code, or "". Any other address is given back as it is. */
async function addressOf(key: string): Promise<string> {
  if (!isCode(key)) return key;
  const look = async () => { for (const [slug, r] of (await directory()).yards) if (codeOf(r) === key) return slug; return ""; };
  const now = await look();
  if (now || Date.now() - (dir?.at ?? 0) < 3000) return now;
  freshDirectory(); // its page may have opened a moment ago through another server
  return look();
}

/** Addresses of this company, by firm. One claimed before its firms had their own pages counts for the main firm. */
export async function slugsOf(org: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}, old: string[] = [];
  for (const [k, o] of (await directory()).yards) if (o.org === org) { if (o.firm) out[o.firm] = k; else old.push(k); }
  if (old.length) { const st = (await readStock(org)).settings, f = pageFirm(st); out[f] ??= old[0]; }
  return out;
}
export const slugOf = async (org: string, firm: string) => (await slugsOf(org))[firm] ?? "";
/** An address its firm has since changed: the one it has now, or "". */
export async function movedTo(slug: string): Promise<string> {
  const d = await directory(), was = d.yards.has(slug) ? undefined : d.old.get(slug);
  return was ? await slugOf(was.org, was.firm || pageFirm((await readStock(was.org)).settings)) : "";
}
/** Gives a firm's page its address. The one it had leads to the new one from then on. Returns false when another company or firm has it. */
export async function claimSlug(org: string, slug: string, firm: string): Promise<boolean> {
  const main = pageFirm((await readStock(org)).settings), mine = (o: Ref) => o.org === org && (o.firm || main) === (firm || main);
  // Looked at and changed in one step, so two companies pressing at the same moment cannot both get it.
  let ok = true;
  await editBook((b) => {
    const yards = { ...b.yards }, old = { ...b.old };
    ok = (!yards[slug] || mine(yards[slug])) && (!old[slug] || mine(old[slug]));
    if (!ok) return null;
    for (const [k, o] of Object.entries(yards)) if (mine(o)) { delete yards[k]; old[k] = { org, firm, at: new Date().toISOString() }; }
    yards[slug] = { org, firm };
    delete old[slug];
    for (const [k] of Object.entries(old).filter(([, o]) => mine(o)).sort(([, p], [, q]) => q.at.localeCompare(p.at)).slice(OLD_KEPT)) delete old[k];
    return { ...b, yards, old };
  });
  // Read back: an address that was not kept must never be handed out as if it were.
  if (ok && !(await directory()).yards.has(slug)) throw new Error("the address was not saved");
  return ok;
}
/** The address of a firm's page, making one from its name the first time it is opened from the dashboard. */
export async function ensureSlug(org: string, want?: string | null): Promise<{ slug: string; firm: string }> {
  const st = (await readStock(org)).settings, firm = pageFirm(st, want);
  const have = await slugOf(org, firm);
  if (have) return { slug: have, firm };
  const me = stockOf({ settings: st, lots: [], blocks: [] }, firm).settings, words = slugify(marketOf(me).name || me.company || "") || "stone-yard", base = words.replace(/-/g, ""), city = slugify((me.city ?? "").split(",")[0]).replace(/-/g, "");
  const tries = [marketOf(me).slug ?? "", base, words, ...(city ? [`${base}${city}`] : []), ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${base}${n}`), `${base}-${org.slice(0, 6)}`].map((x) => x.slice(0, 48).replace(/-+$/, "")).map((x) => (x.length < 3 ? `${x}stone` : x)).filter(validSlug);
  for (const slug of tries) if (await claimSlug(org, slug, firm)) return { slug, firm };
  throw new Error("no free address");
}
/** The firms of a group this person works in, for the switch on its pages. */
export async function firmList(org: string, only?: string[]) {
  return orderedFirms((await readStock(org)).settings).filter((f) => !only?.length || only.includes(f.id)).map((f) => ({ id: f.id, name: f.name }));
}
/** Opens a company's own site to buyers, or closes it. Whether it is on the shared marketplace too stays as the company chose. */
export async function publishPage(org: string, firm: string, on: boolean) {
  const { slug } = await ensureSlug(org, firm);
  await change<StoneSettings>(org, "settings", {} as StoneSettings, (st) => { setPageSettings(st, firm, { ...pageSettings(st, firm), on, slug }); return st; });
  freshStock(org);
}
export async function hideYard(org: string, hide: boolean) {
  await editBook((b) => { const hidden = { ...b.hidden }; if (hide) hidden[org] = new Date().toISOString(); else delete hidden[org]; return { ...b, hidden }; });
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
async function readStock(org: string, ttl = STOCK_TTL): Promise<StockIn> {
  const c = stock.get(org);
  if (c && Date.now() - c.at < ttl) return c.v;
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

export type YardStock = { org: string; firm: string; /** its name on the marketplace, as a code */ code: string; yard: Yard; list: ListingFull[]; data: StockIn; leadEmail: string; /** numbers told on WhatsApp */ alertTo: string[]; lang: "en" | "hi"; /** buyers can see it */ on: boolean; /** its stock is on the shared marketplace too */ listed: boolean; state: PageState; /** the company itself is looking */ own?: OwnStock };

/**
 * A firm's page. `viewer` is the company of the person looking: it sees its own page before buyers do, with its stock read
 * a second ago at most. The address may also be the page's code: what comes back is still the whole page, for the server
 * to work with; `forBuyers` and `loadOffer` give what may be shown on the marketplace.
 */
export async function loadYard(key: string, viewer = ""): Promise<YardStock | null> {
  const slug = await addressOf(key);
  if (!slug) return null;
  if (slug === SAMPLE_SLUG) return sampleYard();
  let d = await directory();
  // A page opened a moment ago through another server: look again before saying it does not exist.
  // Someone signed in may be on the way to the page that was given its address a moment ago: they are never told it is missing from an old list.
  // Read again even when the list was just renewed: another part of this page may have done that while this one waited.
  if (!d.yards.has(slug)) { if (Date.now() - (dir?.at ?? 0) > (viewer ? 200 : 3000)) freshDirectory(); d = await directory(); }
  const ref = d.yards.get(slug), own = !!viewer && ref?.org === viewer;
  if (!ref || (d.hidden.has(ref.org) && !own)) return null;
  const all = await readStock(ref.org, own ? 1000 : STOCK_TTL), firm = pageFirm(all.settings, ref.firm);
  // The firm was removed from the group since: its page goes with it.
  if (ref.firm && ref.firm !== firm) return null;
  const data = stockOf(all, firm), m = marketOf(data.settings), on = !!m.on && !d.hidden.has(ref.org);
  if (!own && (!on || (await locked(ref.org)))) return null;
  // A code is only used on the marketplace: a company that opted out is not there, not even for itself.
  if (isCode(key) && m.listed === false) return null;
  const list = listingsOf({ slug }, data);
  return { org: ref.org, firm, code: codeOf(ref), yard: yardOf({ slug }, data, list), list, data, leadEmail: m.email ?? "", alertTo: alertNumbers(m, data.settings.phone), lang: all.settings.whatsapp?.lang === "hi" ? "hi" : "en", on, listed: on && inMarket(m), state: d.hidden.has(ref.org) ? "down" : m.on ? "open" : m.on === false ? "off" : "new", ...(own ? { own: ownStock(all, firm) } : {}) };
}

// ─── The sample company: the shared demo account, always marked as a sample ───

const findDemoOrg = () => (NO_DB ? Promise.resolve("") : homeOrg().catch((e) => { console.error("market sample: demo account", e instanceof Error ? e.message : e); return ""; }));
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
  return { org: "", firm: "", code: SAMPLE_SLUG, on: true, listed: true, state: "open", yard: { ...yardOf(o, data, list), phone: "", whatsapp: "", address: "" }, list, data, leadEmail: "", alertTo: [], lang: "en" };
}

const alsoCalled = (y: YardStock) => [y.data.settings.company ?? "", ...(y.data.settings.firms ?? []).map((f) => f.name)];
/** A page as the marketplace shows it: the stone, and nothing that says who has it. The sample company is nobody, so it stays. */
function forBuyers(y: YardStock): { yard: Yard; list: Listing[] } {
  if (y.yard.sample) return { yard: y.yard, list: y.list.map(brief) };
  const more = alsoCalled(y);
  return { yard: maskYard(y.yard, y.code, more), list: y.list.map((x) => maskListing(brief(x), y.yard, y.code, more)) };
}

export type Market = { yards: Yard[]; listings: Listing[]; at: number; /** companies whose stock could not be read just now */ failed?: string[] };
export async function loadMarket(): Promise<Market> {
  const d = await directory(), failed: string[] = [];
  const real = (await Promise.all([...d.yards.keys()].map((slug) => loadYard(slug).catch((e) => { console.error("market yard", slug, e instanceof Error ? e.message : e); failed.push(codeOf(d.yards.get(slug)!)); return null; })))).filter((x): x is YardStock => !!x?.listed);
  const all = (real.reduce((a, y) => a + y.list.length, 0) < SAMPLE_UNTIL ? [...real, await sampleYard()] : real).map(forBuyers);
  return { yards: all.map((y) => y.yard), listings: all.flatMap((y) => y.list), at: Date.now(), failed };
}

/** One listing by its id, also when it has just sold out, so a shared link still says what happened. */
export async function loadListing(key: string, id: string, viewer = ""): Promise<{ y: YardStock; x: ListingFull } | null> {
  const y = await loadYard(key, viewer);
  if (!y) return null;
  const { slug } = y.yard;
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

/** One stone for the marketplace, with its yard as buyers may see it. */
export async function loadOffer(code: string, id: string, viewer = ""): Promise<{ x: ListingFull; yard: Yard; on: boolean } | null> {
  if (!isCode(code) && code !== SAMPLE_SLUG) return null;
  const r = await loadListing(code, id, viewer);
  if (!r) return null;
  const { y, x } = r;
  return { x: y.yard.sample ? x : maskListing(x, y.yard, y.code, alsoCalled(y)), yard: forBuyers(y).yard, on: y.on };
}
/** The slabs of one lot, for a page that is open. Asked for by code, their photos are given by code too. */
export async function loadSlabs(key: string, id: string, viewer = "") {
  const r = await loadListing(key, id, viewer);
  return r && { items: isCode(key) ? maskSlabs(r.x.items, r.y.yard.slug, key) : r.x.items, sold: r.x.sold };
}

/** May this stored file be seen by everyone? Only photos of the page and of stock that is on it. */
export async function publicFile(key: string, id: string, viewer = ""): Promise<{ mime: string; data: string } | null> {
  if (key === SAMPLE_SLUG) return null;
  const y = await loadYard(key, viewer);
  if (!y) return null;
  const url = `/api/market/img/${y.yard.slug}/${id}`;
  // By code only the stone: a logo or a photo of the yard would say whose it is.
  const ok = (!isCode(key) && [y.yard.logo, y.yard.cover, ...y.yard.photos].includes(url)) || y.list.some((x) => x.photos.includes(url) || x.items.some((q) => q.photo === url));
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

/** Tells the company at once, on every channel it has: email, and WhatsApp to up to three numbers. */
export async function tellCompany(y: YardStock, l: Lead) {
  const a = leadAlert(y.yard.name, l, y.lang);
  const wa = y.alertTo.length && (await allowAttempt([`mka:${y.org}`], 60, 86400)) ? Promise.all(y.alertTo.map((n) => sendLeadAlert(n, a))) : null;
  const [mailed, sent] = await Promise.all([mailLead(y.org, y.leadEmail, y.yard.name, l).catch((e) => { console.error("market mail", e); return false; }), wa]);
  return mailed || !!sent?.some((r) => r.ok);
}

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
  const url = `${SITE_URL}/marketplace/manage?t=leads${l.firm ? `&firm=${l.firm}` : ""}`;
  const subject = l.kind === "need" ? `Marketplace: ${l.name} needs ${l.need?.stone || "stone"}` : `Marketplace: ${l.name} asked about ${l.items[0]?.name ?? company}`;
  const d = l.phone.replace(/\D/g, ""), wa = `https://wa.me/${d.length === 10 ? `91${d}` : d}?text=${encodeURIComponent(`Hello ${l.name}, this is ${company}. Thank you for your enquiry${l.items.length ? ` about ${l.items.map((i) => `${i.name}${i.code ? ` (${i.code})` : ""}`).join(", ")}` : ""}.`)}`;
  const text = `${l.name} sent an enquiry to ${company} from ${MARKET_NAME}.\n\n${on.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nReply on WhatsApp: ${wa}\nOpen your enquiries: ${url}`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:28px 22px;color:#1b1d1c"><div style="font-weight:700;font-size:18px">Sankhya OS</div>
<h1 style="font-size:20px;margin:22px 0 14px;line-height:1.25">${esc(subject.replace(/^Marketplace: /, ""))}</h1><table style="border-collapse:collapse;font-size:15px">${on.map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#7f837f;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:6px 0">${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>
<a href="${esc(wa)}" style="display:inline-block;margin:22px 8px 0 0;background:#0d6b4e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Reply on WhatsApp</a><a href="${url}" style="display:inline-block;margin-top:10px;background:#e4e7e1;color:#1b1d1c;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:600">Open your enquiries</a></div>`;
  return (await sendUpdate(to, { subject, text, html })).ok;
}

/** Companies whose stock fits what a buyer asked for, best first. */
export function matchNeed(m: Market, need: { stone: string; area: number }): string[] {
  const words = need.stone.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !["marble", "granite", "stone", "slab", "slabs", "for", "the", "and", "with"].includes(w));
  const known = wordsOf(m.listings.filter((x) => !x.sample && x.kind === "slab"));
  const fixed = words.map((w) => ([...known].some((k) => k.includes(w)) ? w : meant(w, known) || w));
  const kind = /granite/i.test(need.stone) ? "granite" : /marble/i.test(need.stone) ? "marble" : "";
  const score = new Map<string, number>();
  for (const x of m.listings) {
    if (x.sample || x.kind !== "slab") continue;
    const hay = `${x.name} ${x.aliases.join(" ")} ${x.colour} ${x.material}`.toLowerCase();
    const hits = fixed.filter((w) => hay.includes(w)).length;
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
  return Promise.all([...d.yards].map(async ([slug, { org, firm }]) => {
    const [y, x, all] = await Promise.all([d.hidden.has(org) ? null : loadYard(slug).catch(() => null), leadsOf(org).catch(() => null), readStock(org).catch(() => null)]);
    const s = all ? stockOf(all, pageFirm(all.settings, firm)).settings : null, leads = (x?.leads ?? []).filter((l) => !firm || !l.firm || l.firm === firm);
    const views = Object.entries(x?.stats ?? {}).sort(([a], [b]) => b.localeCompare(a)).slice(0, 30).reduce((a, [, v]) => a + (v.v ?? 0), 0);
    return { org, slug, seenAs: maskName(codeOf({ org, firm })), name: marketOf(s).name || s?.company || slug, city: marketOf(s).city || s?.city || "", hidden: d.hidden.has(org), on: !!marketOf(s).on, live: !!y, listed: !!y?.listed, lots: y?.yard.lots ?? 0, blocks: y?.yard.blocks ?? 0, sqft: y?.yard.sqft ?? 0, leads: leads.length, won: leads.filter((l) => l.status === "won").length, views };
  }));
}
