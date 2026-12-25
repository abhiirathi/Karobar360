// On the marketplace a buyer never learns which company has a stone. Each firm's page gets a code that says nothing about
// it: the code stands in for its address in links, photo addresses, live figures and enquiries, and "Supplier K7QF" for
// its name. The company's own site (<address>.sankhyaos.co.in), which it shares itself, still carries its name.
import type { Listing, PubSlab, Yard } from "./types";

/** Never a company's address: those have no underscore (validSlug). */
export const isCode = (v: string) => /^s_[a-z2-9]{8}$/.test(v);
export const maskName = (code: string) => `Supplier ${code.slice(2, 6).toUpperCase()}`;

const flat = (v: string) => v.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]+/g, "");
/** A phone number, an address on the web, or a way to look the company up. */
const TELLS = /(?:\d[\s().-]*){8,}|@|https?:|www\.|\.(?:com|in|net|org|co)\b|whats ?app|instagram|facebook/i;
/** Words the seller typed, unless they give away who is selling. */
const safe = (t: string, names: string[], tells = true) => { const f = flat(t); return (tells && TELLS.test(t)) || names.some((n) => f.includes(n)) ? "" : t; };
const namesOf = (y: { slug: string; name: string }, more: string[] = []) => [y.name, y.slug, ...more].map(flat).filter((n) => n.length > 3);

type Who = { slug: string; name: string };
const photo = (p: string, slug: string, code: string) => (p.startsWith(`/api/market/img/${slug}/`) ? `/api/market/img/${code}/${p.slice(`/api/market/img/${slug}/`.length)}` : p);
export const maskSlabs = (xs: PubSlab[], slug: string, code: string) => xs.map((s) => (s.photo ? { ...s, photo: photo(s.photo, slug, code) } : s));

export function maskListing<T extends Listing & { items?: PubSlab[] }>(x: T, y: Who, code: string, more?: string[]): T {
  const n = namesOf(y, more);
  return {
    ...x, yard: code, company: maskName(code), name: safe(x.name, n) || "Natural stone", aliases: x.aliases.filter((a) => safe(a, n)), code: safe(x.code, n, false), finish: safe(x.finish, n), text: safe(x.text, n),
    photos: x.photos.map((p) => photo(p, y.slug, code)), ...(x.items ? { items: maskSlabs(x.items, y.slug, code) } : {}),
  };
}
/** Written out field by field: a new field of a company's page stays private until it is put here on purpose. */
export function maskYard(y: Yard, code: string, more?: string[]): Yard {
  const n = namesOf(y, more);
  return {
    slug: code, name: maskName(code), city: y.city, works: y.works.filter((w) => safe(w, n)), services: y.services.filter((w) => safe(w, n)), lots: y.lots, blocks: y.blocks, sqft: y.sqft,
    tagline: "", about: "", since: "", address: "", map: "", hours: "", phone: "", whatsapp: "", website: "", instagram: "", logo: "", cover: "", photos: [],
  };
}
