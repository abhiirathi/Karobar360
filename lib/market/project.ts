// Turns a company's own records into what buyers see. There is no copy of the stock anywhere: every listing is worked
// out from the lots, blocks and reservations of the company at the moment someone looks, so a sale, a reservation or a
// new lot in Sankhya OS is on the marketplace at once. Nothing private is copied over: no cost, supplier, customer,
// rack, invoice or internal note.
import { inStock } from "@/lib/stone/godowns";
import { firmsOf, firmOf } from "@/lib/stone/firms";
import { freeCount, freeSlabs, freeSqft } from "@/lib/stone/reserve";
import type { Block, SlabLot, StoneSettings } from "@/lib/stone/types";
import { isColour, materialOf, stoneLook } from "./stones";
import type { Listing, ListingFull, LiveMap, MarketSettings, ShowRule, Yard } from "./types";

export type StockIn = { settings: StoneSettings; lots: SlabLot[]; blocks: Block[] };
export type ProjectOpts = { slug: string; sample?: boolean };

const r1 = (n: number) => Math.round(n * 10) / 10;
const s = (v: unknown, n = 400) => String(v ?? "").trim().slice(0, n);
const list = (v: unknown, n = 12) => (Array.isArray(v) ? v.map((x) => s(x, 60)).filter(Boolean).slice(0, n) : []);

export const marketOf = (st?: StoneSettings | null): MarketSettings => st?.market ?? {};

const FILE = /^file:([0-9a-f-]{36})$/i;
/** A stored photo as a public address. Only the company's stored files and our own sample photos can be shown. */
export function publicPhoto(slug: string, p: string | undefined): string {
  const id = FILE.exec(p ?? "")?.[1];
  if (id) return `/api/market/img/${slug}/${id}`;
  return p && /^\/(demo-photos|market)\/[\w./-]+$/.test(p) && !p.includes("..") ? p : "";
}
const photosOf = (slug: string, ps: (string | undefined)[]) => [...new Set(ps.map((p) => publicPhoto(slug, p)).filter(Boolean))].slice(0, 12);

/** Does the company's rule, or its choice on this one item, put it on the marketplace? */
export function onShow(rule: ShowRule | undefined, item: { market?: { show?: boolean }; photos?: string[]; slabs?: { photos?: string[] }[] }): boolean {
  if (rule === "off" || item.market?.show === false) return false;
  if (item.market?.show) return true;
  if (rule === "pick") return false;
  if (rule === "photo") return !!item.photos?.length || !!item.slabs?.some((x) => x.photos?.length);
  return true;
}

/** The price buyers see for a lot or block, or 0 when the company keeps it to itself. Only a selling price: never a cost. */
export function publicPrice(m: MarketSettings, x: SlabLot | Block): number {
  const lot = "lotNo" in x, show = x.market?.price ?? (lot ? !!m.rates : !!m.blockRates);
  return show ? Math.max(0, Math.round(Number(x.market?.rate ?? (lot ? (x as SlabLot).listRate : 0)) || 0)) : 0;
}

const companyName = (st: StoneSettings) => s(marketOf(st).name || st.company, 90);
const cityOf = (x: { firmId?: string }, st: StoneSettings) => {
  const f = firmsOf(st).find((q) => q.id === firmOf(x as Parameters<typeof firmOf>[0], st));
  return s(marketOf(st).city || f?.city || st.city, 60);
};
const known = (g: string) => (/^(A|B|C|Commercial)$/.test(g) ? g : "");

function base(o: ProjectOpts, st: StoneSettings, x: SlabLot | Block) {
  const look = stoneLook(x.variety, x.stoneType);
  return {
    id: x.id, yard: o.slug, company: companyName(st), city: cityOf(x, st), name: s(x.variety, 80), aliases: list(x.aliases, 5),
    material: materialOf(x.variety, x.stoneType), colour: isColour(x.market?.colour) ? x.market!.colour! : look.colour, tex: look.tex,
    grade: known(x.grade), text: s(x.market?.text, 240), top: !!x.market?.top, ...(o.sample ? { sample: true } : {}),
  };
}

export function lotListing(o: ProjectOpts, d: StockIn, l: SlabLot): ListingFull {
  const m = marketOf(d.settings), tell = m.qty !== false;
  const rate = publicPrice(m, l), free = freeSlabs(l), sqft = r1(freeSqft(l)), n = freeCount(l);
  const freeIds = new Set(free.map((x) => x.id));
  const sized = (free.length ? free : l.slabs ?? []).filter((x) => x.l > 0 && x.w > 0);
  const avg = (k: "l" | "w") => (sized.length ? Math.round(sized.reduce((a, x) => a + x[k], 0) / sized.length) : 0);
  const block = l.blockId ? d.blocks.find((b) => b.id === l.blockId) : undefined;
  const own = photosOf(o.slug, [...(l.photos ?? []), ...(l.slabs ?? []).filter((x) => freeIds.has(x.id)).flatMap((x) => x.photos ?? [])]);
  return {
    ...base(o, d.settings, l), kind: "slab", code: s(l.lotNo, 40), imported: l.source === "import" || !!l.shipmentId || block?.source === "import",
    thicknessMm: Number(l.thicknessMm) || 0, finish: s(l.finish, 40), l: avg("l"), w: avg("w"),
    slabs: tell ? n : -1, sqft: tell ? sqft : -1, rate, per: m.priceBy === "slab" || m.priceBy === "both" ? m.priceBy : "sqft", each: rate && n > 0 ? Math.round((rate * sqft) / n / 10) * 10 : 0, ...(m.nego && rate ? { nego: true } : {}),
    photos: own.length ? own : photosOf(o.slug, block?.photos ?? []), at: s(l.createdAt, 10), sold: !(sqft > 0),
    // A buyer picks slabs by size and photo. Slab numbers stay inside the company.
    items: tell ? (l.slabs ?? []).filter((x) => x.status === "stock").slice(0, 400).map((x) => ({ id: x.id, l: x.l, w: x.w, sqft: r1(x.sqft), grade: known(x.grade), free: freeIds.has(x.id), ...(x.photos?.[0] && publicPhoto(o.slug, x.photos[0]) ? { photo: publicPhoto(o.slug, x.photos[0]) } : {}) })) : [],
  };
}

export function blockListing(o: ProjectOpts, d: StockIn, b: Block): ListingFull {
  const m = marketOf(d.settings), rate = publicPrice(m, b);
  return {
    ...base(o, d.settings, b), kind: "block", code: s(b.no, 40), imported: b.source === "import", thicknessMm: 0, finish: "", l: Math.round(b.l), w: Math.round(b.w), h: Math.round(b.h),
    tonnes: r1(b.tonnes || b.billedTonnes || 0), slabs: 1, sqft: 0, rate, per: b.market?.per === "block" ? "block" : "tonne", each: 0, ...(m.nego && rate ? { nego: true } : {}), photos: photosOf(o.slug, b.photos ?? []), at: s(b.receivedOn || b.date, 10), sold: !inStock(b), items: [],
  };
}

/** Everything of this company that is on the marketplace now, its picks first, then the newest. */
export function listingsOf(o: ProjectOpts, d: StockIn): ListingFull[] {
  const m = marketOf(d.settings);
  const lots = d.lots.filter((l) => l.variety && onShow(m.slabs, l)).map((l) => lotListing(o, d, l)).filter((x) => !x.sold);
  const blocks = d.blocks.filter((b) => b.variety && inStock(b) && onShow(m.blocks, b)).map((b) => blockListing(o, d, b));
  return [...lots, ...blocks].sort((a, b) => Number(b.top) - Number(a.top) || Number(!!b.photos.length) - Number(!!a.photos.length) || b.at.localeCompare(a.at));
}

const link = (v: unknown, hosts?: RegExp) => { const t = s(v, 300); if (!t) return ""; const u = /^https?:\/\//i.test(t) ? t : `https://${t}`; try { const h = new URL(u); return /^https?:$/.test(h.protocol) && h.hostname.includes(".") && (!hosts || hosts.test(h.hostname)) ? u : ""; } catch { return ""; } };
export const MAP_HOSTS = /(^|\.)(google\.[a-z.]+|goo\.gl)$/i;
export const digits = (v: unknown) => s(v, 40).replace(/\D/g, "");

/** Until a logo is put on the page, the one on the company's invoices. Pictures only, and small. */
const ownLogo = (v: unknown) => (typeof v === "string" && v.length < 300_000 && /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : "");

export function yardOf(o: ProjectOpts, d: StockIn, ls: Listing[]): Yard {
  const m = marketOf(d.settings), st = d.settings;
  return {
    slug: o.slug, name: companyName(st), tagline: s(m.tagline, 140), about: s(m.about, 2000), since: /^\d{4}$/.test(s(m.since)) ? s(m.since) : "",
    address: s(m.address || st.address, 240), city: s(m.city || st.city, 60), map: link(m.map, MAP_HOSTS), hours: s(m.hours, 80),
    phone: s(m.phone || st.phone, 30), whatsapp: digits(m.whatsapp || m.phone || st.phone), website: link(m.website), instagram: s(m.instagram, 60).replace(/^.*instagram\.com\//i, "").replace(/[^\w.]/g, ""),
    works: list(m.works, 16), services: list(m.services, 12), logo: publicPhoto(o.slug, m.logo) || (o.sample ? "" : ownLogo(st.logo)), cover: publicPhoto(o.slug, m.cover), photos: photosOf(o.slug, m.photos ?? []),
    ...(o.sample ? { sample: true } : {}), lots: ls.filter((x) => x.kind === "slab").length, blocks: ls.filter((x) => x.kind === "block").length, sqft: Math.round(ls.reduce((a, x) => a + Math.max(0, x.sqft), 0)),
  };
}

/** Changes when anything a buyer sees of a stone other than its figures does: photos, name, finish, the seller's line. */
export function markOf(x: Listing) {
  const t = [x.name, x.code, x.finish, x.thicknessMm, x.grade, x.text, x.top, x.colour, x.l, x.w, x.h, x.tonnes, x.per, x.nego, x.company, ...x.photos].join("|");
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
export const liveOf = (ls: Listing[]): LiveMap => Object.fromEntries(ls.map((x) => [`${x.yard}/${x.id}`, [x.sqft, x.slabs, x.rate, markOf(x)]]));
/** A listing without its slab list, for lists and searches. */
export const brief = ({ items: _i, ...x }: ListingFull): Listing => x;

export const slugify = (v: string) => v.normalize("NFKD").toLowerCase().replace(/&/g, " and ").replace(/\b(pvt|private|ltd|limited|llp|inc)\b\.?/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48).replace(/-+$/, "");
/** Addresses the marketplace itself uses. */
export const RESERVED_SLUGS = new Set(["open", "pass", "store", "staging", "shop", "stone", "demo", "blog", "support", "cdn", "static", "assets", "ftp", "smtp", "imap", "pop", "webmail", "autodiscover", "dev", "test", "status", "docs", "login", "pay", "ns1", "ns2", "blocks", "planner", "manage", "stones", "companies", "saved", "sell", "requirement", "api", "admin", "sample-yard", "about", "www", "app", "mail", "help", "search", "sankhyaos", "marketplace"]);
export const validSlug = (v: string) => /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/.test(v) && !RESERVED_SLUGS.has(v);
/** Why an address cannot be used, or "". */
export const slugProblem = (v: string) => (validSlug(v) ? "" : RESERVED_SLUGS.has(v) ? "The marketplace uses this address itself. Try your company name." : "The page address needs 3 to 48 small letters, numbers and dashes.");
export const stonePath = (x: Pick<Listing, "id" | "name">) => `${slugify(x.name) || "stone"}--${encodeURIComponent(x.id)}`;
/** A stone's page on the marketplace. On a company's own site use `useStoneHref` (components/market/where.tsx). */
export const stoneHref = (x: Pick<Listing, "yard" | "id" | "name">) => `/marketplace/${x.yard}/${stonePath(x)}`;
export const idOfPath = (p: string) => { const i = p.lastIndexOf("--"); try { return decodeURIComponent(i >= 0 ? p.slice(i + 2) : p); } catch { return ""; } };
