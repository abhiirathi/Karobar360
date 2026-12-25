import { describe, expect, it } from "vitest";
import { seed } from "@/lib/stone/seed";
import { mainFirm, stockOf } from "@/lib/market/firm";
import { isCode, maskListing, maskName, maskYard } from "@/lib/market/mask";
import { brief, listingsOf, liveOf, validSlug, yardOf } from "@/lib/market/project";
import { apart, find, meant, wordsOf } from "@/lib/market/search";
import type { Listing } from "@/lib/market/types";

const CODE = "s_k7qfm2xd", SLUG = "shyamstones", PHONE = "9829012345";
const FILE = "file:0b9e4d1c-1111-4222-8333-444455556666";
const page = () => {
  const d = seed(), f = mainFirm(d.settings), s = stockOf(d, f);
  s.settings.company = "Shyam Stone Gallery";
  s.settings.market = { on: true, rates: true, name: "Shyam Stone Gallery", tagline: "Shyam since 1990", about: "Call Shyam", since: "1990", address: "Marble Mandi, Gate 2", city: "Kishangarh", map: "https://maps.google.com/shyam", hours: "9 to 6", phone: PHONE, whatsapp: PHONE, website: "shyamstones.in", instagram: "shyamstones", works: ["Makrana Albeta", "Shyam Stone Gallery special"], services: ["Delivery across India"], logo: FILE, cover: FILE, photos: [FILE] };
  const l = s.lots[0];
  l.photos = [FILE]; l.aliases = ["Albeta White", "Shyam-Stone Gallery White"]; l.market = { text: `Call ${PHONE.slice(0, 5)} ${PHONE.slice(5)}` };
  l.slabs?.forEach((x) => { x.photos = [FILE]; });
  const ls = listingsOf({ slug: SLUG }, s);
  return { d, s, lot: l, ls, y: yardOf({ slug: SLUG }, s, ls) };
};

describe("marketplace: whose stone it is stays private", () => {
  it("lets no name, address, phone, link or logo of the supplier through", () => {
    const { ls, y } = page(), out = ls.map((x) => maskListing(x, y, CODE)), yard = maskYard(y, CODE);
    const all = JSON.stringify([out, out.map(brief), yard, liveOf(out)]);
    for (const x of [SLUG, "shyam", PHONE, "98290", "Marble Mandi", "1990", "9 to 6", "maps.google"]) expect(all.toLowerCase().includes(x.toLowerCase()), x).toBe(false);
    expect(yard).toMatchObject({ name: maskName(CODE), phone: "", whatsapp: "", address: "", logo: "", cover: "", photos: [], city: "Kishangarh", lots: y.lots });
  });
  it("keeps what a buyer needs: the stone, its size, price, stock and photos", () => {
    const { ls, y, lot } = page(), was = ls.find((x) => x.id === lot.id)!, x = maskListing(was, y, CODE);
    expect(x).toMatchObject({ id: was.id, name: was.name, code: was.code, sqft: was.sqft, slabs: was.slabs, rate: was.rate, city: was.city, yard: CODE, company: maskName(CODE), text: "", aliases: ["Albeta White"] });
    expect(x.photos[0]).toBe(`/api/market/img/${CODE}/${FILE.slice(5)}`);
    expect(x.items.length).toBe(was.items.length);
    expect(x.items[0].photo).toBe(x.photos[0]);
  });
  it("uses a code no company can take as its address", () => {
    expect(isCode(CODE)).toBe(true);
    expect(validSlug(CODE)).toBe(false);
    for (const s of [SLUG, "s-k7qfm2xd", "sample-yard", "s_K7QFM2XD", ""]) expect(isCode(s)).toBe(false);
  });
  it("leaves a harmless line from the seller as it was", () => {
    const { ls, y } = page();
    expect(maskListing({ ...ls[0], text: "Even grey veins, 18 mm, two bundles" }, y, CODE).text).toBe("Even grey veins, 18 mm, two bundles");
  });
});

describe("marketplace: searching by words", () => {
  const { ls } = page(), base = ls[0];
  const xs: Listing[] = [["Carrara White", "white"], ["Morwad White", "white"], ["Statuario", "white"], ["Jalore Rosy Pink", "pink"]].map(([name, colour], i) => ({ ...base, id: `t${i}`, name, colour: colour as Listing["colour"], aliases: [], code: `L-10${i}`, kind: i === 3 ? "block" : "slab" }));
  const names = (q: string) => { const f = find(q, xs); return [xs.filter(f.hit).map((x) => x.name), f.as] as const; };
  it("finds a stone that is spelt another way, and says so", () => {
    expect(names("carara")).toEqual([["Carrara White"], "carrara"]);
    expect(names("morvad white")).toEqual([["Morwad White"], "morwad white"]);
    expect(names("statuaryo")).toEqual([["Statuario"], "statuario"]);
  });
  it("takes a word that matches as it is typed", () => {
    expect(names("carrara")).toEqual([["Carrara White"], ""]);
    expect(names("L-101")).toEqual([["Morwad White"], ""]);
    expect(names("")[0]).toHaveLength(4);
  });
  it("does not turn black into block, or one lot number into another", () => {
    expect(names("black")[0]).toEqual([]);
    expect(names("black granite")[0]).toEqual([]);
    expect(names("L-109")[0]).toEqual([]);
    expect(meant("zzzzzz", wordsOf(xs))).toBe("");
  });
  it("counts letters changed, added, dropped and swapped", () => {
    expect([apart("carara", "carrara", 2), apart("ab", "ba", 2), apart("same", "same", 1), apart("onyx", "marble", 1)]).toEqual([1, 1, 0, 2]);
  });
});
