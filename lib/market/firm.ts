// Whose page it is. A company with one business has one page. A group (mine, unit, distribution…) has one page per firm:
// each shows that firm's own stock under its own name, exactly what the dashboard shows with that firm selected.
import { firmOf, firmsOf } from "@/lib/stone/firms";
import { distFirms, hasDistribution, lotInDistribution } from "@/lib/stone/flow";
import { freeSqft } from "@/lib/stone/reserve";
import { inStock } from "@/lib/stone/godowns";
import type { SlabLot, StoneDB, StoneSettings } from "@/lib/stone/types";
import { onShow, type StockIn } from "./project";
import type { MarketSettings, OwnStock } from "./types";

const group = (s?: StoneSettings | null) => firmsOf(s ?? undefined).length > 1;
/** The firm a group's page is of when none is named: its distribution, where slabs are sold from. */
export const mainFirm = (s?: StoneSettings | null): string => (group(s) ? (distFirms(s!)[0] ?? firmsOf(s!).find((f) => f.modules.depot || f.modules.trading) ?? firmsOf(s!)[0]).id : "");
/** The firm asked for, else the main one. "" when the company has a single business. */
export const pageFirm = (s: StoneSettings | null | undefined, want?: string | null): string => (group(s) ? firmsOf(s!).find((f) => f.id === want)?.id ?? mainFirm(s) : "");

/** What is set for this page. A group's page set up before each firm had its own stays with the main firm. */
export function pageSettings(s: StoneSettings | null | undefined, firm: string): MarketSettings {
  if (!s) return {};
  if (!firm) return s.market ?? {};
  return firmsOf(s).find((f) => f.id === firm)?.market ?? (firm === mainFirm(s) ? s.market : undefined) ?? {};
}
export function setPageSettings(s: StoneSettings, firm: string, m: MarketSettings) {
  const f = firm ? s.firms?.find((x) => x.id === firm) : undefined;
  if (f) f.market = m; else s.market = m;
}

/** Is this page's stock on the shared marketplace? Its own site is a separate choice (`on`), and the marketplace needs it open. */
export const inMarket = (m: MarketSettings) => !!m.on && m.listed !== false;
/** Settings → Marketplace: on the shared marketplace (which opens the own site too), or off it with the site left as it is. */
export const withMarket = (m: MarketSettings, on: boolean): MarketSettings => (on ? { ...m, on: true, listed: true } : { ...m, listed: false });
/** Settings → Marketplace: the own site, open or closed. Opening it here never puts the stock on the marketplace by itself. */
export const withPage = (m: MarketSettings, on: boolean): MarketSettings => (on && !m.on ? { ...m, on: true, listed: false } : { ...m, on });

/** Slabs are sold from distribution: while a business has that step, a lot still at the unit is not for sale, unless it was put on show by hand. */
export const forSale = (l: SlabLot, s: StoneSettings) => !!l.market?.show || !hasDistribution({ settings: s } as StoneDB) || lotInDistribution(l, s);

/** Only what this page may show, with the firm's own name, address and phone in place of the group's. */
export function stockOf(d: StockIn, firm: string): StockIn {
  const s = d.settings, f = firm ? firmsOf(s).find((x) => x.id === firm) : undefined;
  if (!f) return { ...d, lots: d.lots.filter((l) => forSale(l, s)) };
  return {
    settings: { ...s, company: f.name || s.company, gstin: f.gstin, address: f.address || (f.city ? "" : s.address), city: f.city || s.city, phone: f.phone || s.phone, logo: f.logo ?? s.logo, modules: f.modules, firms: [f], market: pageSettings(s, firm) },
    lots: d.lots.filter((l) => firmOf(l, s) === f.id && forSale(l, s)),
    blocks: d.blocks.filter((b) => firmOf(b, s) === f.id),
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
/** The firm's stock in the dashboard beside what buyers see of it, so the owner can see that the two agree. */
export function ownStock(d: StockIn, firm: string): OwnStock {
  const s = d.settings, all = d.lots.filter((l) => l.available > 0 && (!firm || firmOf(l, s) === firm)), sale = all.filter((l) => forSale(l, s)), m = pageSettings(s, firm);
  const shown = sale.filter((l) => l.variety && freeSqft(l) > 0 && onShow(m.slabs, l)), sum = (xs: SlabLot[], f: (l: SlabLot) => number) => r1(xs.reduce((a, l) => a + f(l), 0));
  const blocks = d.blocks.filter((b) => inStock(b) && (!firm || firmOf(b, s) === firm));
  return {
    sqft: sum(all, (l) => l.available), lots: all.length, blocks: blocks.length,
    shown: sum(shown, (l) => r1(freeSqft(l))), shownLots: shown.length, shownBlocks: blocks.filter((b) => b.variety && onShow(m.blocks, b)).length,
    kept: sum(sale, (l) => Math.max(0, l.available - freeSqft(l))), unit: sum(all.filter((l) => !forSale(l, s)), (l) => l.available),
    hidden: sum(sale.filter((l) => !shown.includes(l)), (l) => r1(freeSqft(l))), noPhoto: shown.filter((l) => !l.photos?.length && !l.slabs?.some((x) => x.photos?.length)).length,
  };
}
