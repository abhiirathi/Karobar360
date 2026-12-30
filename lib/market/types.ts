// The marketplace: what a company sets in Sankhya OS (settings.market, lot.market, block.market), and what the public sees.
// The public shapes below are the only things that ever leave the server: no costs, suppliers, buyers or notes.

/** Which stock goes on the marketplace: all of it, only what has a photo, only what is picked by hand, or none. */
export type ShowRule = "all" | "photo" | "pick" | "off";

/** A company's page and rules, kept in its settings. Off until the owner switches it on. */
export interface MarketSettings {
  on?: boolean; // its own site is open to buyers
  listed?: boolean; // false = not on the shared marketplace, only on its own site; unset = there too (inMarket in firm.ts)
  slug?: string; // its address: /marketplace/<slug>
  name?: string; // name on the page, when it differs from the company's
  tagline?: string;
  about?: string;
  since?: string; // year
  address?: string;
  city?: string;
  map?: string; // Google Maps link
  hours?: string;
  phone?: string;
  whatsapp?: string;
  email?: string; // enquiries are emailed here; else to the owner
  website?: string;
  instagram?: string;
  works?: string[]; // stones it deals in
  services?: string[]; // cutting to size, delivery, export…
  logo?: string; // "file:<id>"
  cover?: string;
  photos?: string[];
  slabs?: ShowRule; // unset = all
  blocks?: ShowRule; // unset = all
  rates?: boolean; // show the price of slabs
  priceBy?: "sqft" | "slab" | "both"; // how it is shown; unset = per sq ft
  blockRates?: boolean; // show the price of blocks that have one
  nego?: boolean; // "Open to offers" beside every price
  alert?: boolean; // WhatsApp alert for each enquiry and visit; unset = yes
  alertTo?: string; // up to three numbers for it, separated by commas; unset = the page's WhatsApp or phone
  qty?: boolean; // show the exact sq ft and slab count; unset = yes
}

/** Marketplace choices on one lot or block. Everything optional: without them the company's rule decides. */
export interface MarketItem {
  show?: boolean; // true = always, false = never
  top?: boolean; // first on the company's page
  text?: string; // a line for buyers
  colour?: Colour;
  price?: boolean; // true = show its price, false = hide it, whatever the page's rule
  rate?: number; // its price for buyers: a slab lot per sq ft (unset = its list price), a block as `per` says
  per?: BlockPer; // blocks only; unset = tonne
}
export type BlockPer = "tonne" | "block";

export type Colour = "white" | "beige" | "grey" | "black" | "brown" | "green" | "blue" | "pink" | "yellow" | "multi";

export type PubSlab = { id: string; l: number; w: number; sqft: number; grade: string; free: boolean; photo?: string };

/** One lot of slabs, or one block, as buyers see it. */
export interface Listing {
  id: string;
  yard: string; // slug
  company: string;
  city: string;
  kind: "slab" | "block";
  name: string;
  aliases: string[];
  code: string; // lot no. or block no.
  material: string;
  colour: Colour;
  tex: string; // drawn texture, for the room view and lots without a photo
  imported: boolean;
  thicknessMm: number;
  finish: string;
  grade: string;
  l: number; // cm, average slab, or the block
  w: number;
  h?: number;
  tonnes?: number;
  slabs: number; // free slabs (1 for a block); -1 = not told
  sqft: number; // free sq ft; -1 = not told
  rate: number; // ₹; 0 = ask. Slabs: always per sq ft. Blocks: see `per`
  per: "sqft" | "slab" | "both" | BlockPer; // how the price is shown
  each: number; // ₹ for an average slab, when shown by the slab
  nego?: boolean;
  photos: string[];
  text: string;
  top: boolean;
  at: string; // date it came into stock
  sold: boolean;
  sample?: boolean;
}

/** The owner's view of the same stock (sq ft): in the dashboard, and what of it buyers see. shown + kept + hidden + unit = sqft. */
export interface OwnStock { sqft: number; lots: number; blocks: number; shown: number; shownLots: number; shownBlocks: number; /** reserved for a customer */ kept: number; /** still at the manufacturing unit */ unit: number; hidden: number; noPhoto: number }

/** A company's own site as it sees it itself: never opened yet, open to buyers, switched off by the company, or taken down by us. */
export type PageState = "new" | "open" | "off" | "down";

export type ListingFull = Listing & { items: PubSlab[] };

export interface Yard {
  slug: string;
  name: string;
  tagline: string;
  about: string;
  since: string;
  address: string;
  city: string;
  map: string;
  hours: string;
  phone: string;
  whatsapp: string;
  website: string;
  instagram: string;
  works: string[];
  services: string[];
  logo: string;
  cover: string;
  photos: string[];
  sample?: boolean;
  lots: number;
  blocks: number;
  sqft: number;
}

/** Live figures of one listing: [free sq ft, free slabs, rate]. A listing that is missing has sold out or was taken off. */
export type LiveMap = Record<string, [number, number, number, string]>; // free sq ft, free slabs, price, and a mark that changes with anything else on it

export type LeadStatus = "new" | "talking" | "quoted" | "won" | "lost";
export interface LeadItem { id: string; kind: "slab" | "block"; name: string; code: string; slabIds?: string[]; slabs?: number; sqft?: number }
/** A buyer's enquiry, in the company's Marketplace → Enquiries. */
export interface Lead {
  id: string;
  at: string; // ISO time
  kind: "stone" | "company" | "need";
  want: string; // price, visit, sample, hold, callback
  name: string;
  phone: string;
  email: string;
  city: string;
  role: string;
  message: string;
  items: LeadItem[];
  need?: { stone: string; use: string; area: number; budget: number; by: string };
  status: LeadStatus;
  /** the firm of a group whose page it came from */
  firm?: string;
  note?: string;
  partyId?: string;
}
/** Per day: page views, WhatsApp and call taps, enquiries, and views by listing. The last 90 days are kept. */
export type MarketStats = Record<string, { v?: number; w?: number; e?: number; l?: Record<string, number> }>;
