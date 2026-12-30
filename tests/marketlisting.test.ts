// A company chooses whether its stock is on the shared marketplace. Its own site is a separate choice.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { seed } from "@/lib/stone/seed";
import { inMarket, mainFirm, setPageSettings, withMarket, withPage } from "@/lib/market/firm";
import type { MarketSettings } from "@/lib/market/types";
import type { StoneDB } from "@/lib/stone/types";

const HOME = "home-org", ORG = "white-org", OTHER = "other-org";
const db = vi.hoisted(() => ({ data: new Map<string, { data: unknown; version: number }>() }));
// The database, in memory. Everything above it is the real code.
vi.mock("@/lib/server/db", () => ({
  sha: (s: string) => s,
  rpc: async (fn: string, a: Record<string, unknown>) => {
    if (fn === "k_admin_installs") return [{ id: "i0", org_id: HOME, notes: "", email: "", company: "" }];
    if (fn === "k_data_get") return structuredClone(Object.fromEntries((a.p_sections as string[]).flatMap((s) => { const v = db.data.get(`${a.p_org}/${s}`); return v ? [[s, v]] : []; })));
    if (fn === "k_data_put_many") { for (const i of a.p_items as { section: string; data: unknown }[]) { const k = `${a.p_org}/${i.section}`; db.data.set(k, { data: structuredClone(i.data), version: (db.data.get(k)?.version ?? 0) + 1 }); } return { ok: true }; }
    return null;
  },
}));
vi.mock("@/lib/server/license", async (real) => ({ ...(await real<object>()), isDemoRow: (r: { org_id?: string }) => r?.org_id === HOME }));

const put = (org: string, section: string, data: unknown) => db.data.set(`${org}/${section}`, { data: structuredClone(data), version: 1 });
function company(org: string, page: MarketSettings, name: string) {
  const d: StoneDB = seed(), firm = mainFirm(d.settings);
  d.settings.firms!.find((f) => f.id === firm)!.name = name;
  setPageSettings(d.settings, firm, page);
  put(org, "settings", d.settings); put(org, "lots", d.lots); put(org, "blocks", d.blocks);
  return firm;
}
async function open(page: MarketSettings) {
  const m = await import("@/lib/server/market");
  const firm = company(ORG, page, "White Mansion Marble"), f2 = company(OTHER, { on: true }, "Second Stones");
  put(HOME, "mktBook", { yards: { whitemansion: { org: ORG, firm }, second: { org: OTHER, firm: f2 } } });
  m.freshDirectory(); m.freshStock(ORG); m.freshStock(OTHER);
  return m;
}

describe("listing on the marketplace is a choice", () => {
  beforeEach(() => { process.env.K360_SECRET = "test"; vi.resetModules(); db.data.clear(); });

  it("lists a page that is on and has not said otherwise, as before", async () => {
    const m = await open({ on: true }), own = (await m.loadYard("whitemansion"))!;
    expect((await m.loadMarket()).yards.some((y) => y.slug === own.code)).toBe(true);
  });
  it("takes the stock of a company that opted out off every marketplace route, and leaves the others", async () => {
    const m = await open({ on: true, listed: false }), own = (await m.loadYard("whitemansion"))!, other = (await m.loadYard("second"))!, all = await m.loadMarket();
    expect(all.yards.some((y) => y.slug === own.code)).toBe(false);
    expect(all.listings.some((x) => x.yard === own.code)).toBe(false);
    expect(all.listings.some((x) => x.yard === other.code)).toBe(true);
    // Old links by supplier number: the list, a stone, its slabs. Also for the company itself, so what it sees is true.
    expect(await m.loadYard(own.code)).toBeNull();
    expect(await m.loadOffer(own.code, own.list[0].id)).toBeNull();
    expect(await m.loadOffer(own.code, own.list[0].id, ORG)).toBeNull();
    expect(await m.loadSlabs(own.code, own.list[0].id)).toBeNull();
  });
  it("keeps the company's own site open after opting out", async () => {
    const m = await open({ on: true, listed: false }), y = (await m.loadYard("whitemansion"))!;
    expect([y.on, y.listed, y.yard.name]).toEqual([true, false, "White Mansion Marble"]);
    expect(y.list.length).toBeGreaterThan(0);
  });
  it("keeps the opt-out when the page is switched on from its own bar", async () => {
    const m = await open({ on: false, listed: false }), firm = mainFirm(seed().settings);
    await m.publishPage(ORG, firm, true);
    const y = (await m.loadYard("whitemansion"))!;
    expect([y.on, y.listed]).toEqual([true, false]);
  });
  it("tells the company whether its page is new, open, switched off or taken down by us; buyers get nothing unless it is open", async () => {
    for (const [page, state] of [[{}, "new"], [{ on: true }, "open"], [{ on: false }, "off"]] as const) {
      const m = await open(page);
      expect((await m.loadYard("whitemansion", ORG))!.state).toBe(state);
      expect(!!(await m.loadYard("whitemansion"))).toBe(state === "open");
    }
    const m = await open({ on: true });
    await m.hideYard(ORG, true);
    const own = (await m.loadYard("whitemansion", ORG))!;
    expect([own.state, own.on, own.listed]).toEqual(["down", false, false]);
    expect(await m.loadYard("whitemansion")).toBeNull();
  });
});

describe("the two switches in Settings", () => {
  it("reads as listed only while the page is on", () => {
    expect([inMarket({}), inMarket({ on: true }), inMarket({ on: true, listed: false }), inMarket({ on: false })]).toEqual([false, true, false, false]);
  });
  it("joining opens the page too, leaving touches nothing else", () => {
    expect(inMarket(withMarket({ listed: false, tagline: "t" }, true))).toBe(true);
    expect(withMarket({ on: true, tagline: "t" }, false)).toEqual({ on: true, listed: false, tagline: "t" });
  });
  it("opening the own page never lists it on the marketplace by itself; closing it closes both", () => {
    const p = withPage({}, true);
    expect([p.on, inMarket(p)]).toEqual([true, false]);
    expect(inMarket(withPage({ on: true }, true))).toBe(true); // already on: nothing changes
    expect(inMarket(withPage({ on: true }, false))).toBe(false);
  });
});
