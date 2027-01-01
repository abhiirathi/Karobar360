// The quick tour: short cards that point at one thing on the screen at a time, with Back, Next and a close button.
//   welcomeTour → the first look round, different for a mine, a manufacturing unit, a job work unit, a depot, an
//                 import and export firm, and the group view of several firms
//   sectionTour → two to five cards about one section, the first time a new user opens it
// Each step names the elements it may point at (data-tour="…" on the screen). components/stone/Tour.tsx leaves out a
// step whose element is not on the screen, so a right, a switched-off section or an empty list needs no rule here.
// The texts are looked up in lib/i18n/hi.json as whole sentences: change one here and its Hindi must change too
// (tests/tour.test.ts checks).
import { jobOnly } from "./modules";
import type { Firm, Modules } from "./types";

export type Biz = "mine" | "unit" | "jobwork" | "depot" | "trade" | "group" | "other";
export const BIZ: Biz[] = ["mine", "unit", "jobwork", "depot", "trade", "group", "other"];

export type TourIcon = "wave" | "firms" | "numbers" | "market" | "stock" | "unit" | "jobwork" | "trolley" | "stores" | "labour" | "buy" | "sale" | "money" | "people" | "team" | "add" | "list" | "upload" | "photo" | "find" | "share" | "count" | "cut" | "chart" | "settings" | "more" | "help" | "tally" | "save";

export type TourStep = {
  /** data-tour names to point at, the first one on the screen wins. None: a card in the middle. */
  at?: string[];
  icon: TourIcon;
  title: string;
  text: string;
  /** Said instead to someone who may not see costs. */
  noCost?: string;
  /** On a phone: other words or another element. False leaves the step out there. */
  phone?: false | { at?: string[]; title?: string; text?: string };
  /** Only on a phone. */
  phoneOnly?: boolean;
  /** Only for these businesses. */
  for?: Biz[];
  /** The same in every business: left out of the welcome of a second firm. */
  common?: boolean;
};
export type Tour = { id: string; steps: TourStep[] };

/** Which business the screen is showing now. `firm` is null in the group view and in a company with a single firm. */
export function bizOf(firm: Pick<Firm, "kind"> | null, firms: Pick<Firm, "kind">[], m: Modules): Biz {
  if (!firm && firms.length > 1) return "group";
  const kind = (firm ?? firms[0])?.kind;
  if (kind === "mine") return "mine";
  if (kind === "processing") return "unit";
  if (kind === "jobwork") return "jobwork";
  if (kind === "distribution") return "depot";
  if (kind === "trade") return "trade";
  // No kind on record ("other", or an account from before firms): go by what the business does.
  if (jobOnly(m)) return "jobwork";
  const sells = m.depot || m.trading;
  if (m.quarry) return m.processing || sells || m.imports ? "other" : "mine";
  if (m.processing) return "unit";
  if (m.imports || m.exports) return "trade";
  return sells ? "depot" : "other";
}

// ─── Welcome ───

const WELCOME: Record<Biz, [string, string]> = {
  mine: ["Welcome to your mine", "Record each block you cut, then sell it or send it for cutting. Here is a quick look around."],
  unit: ["Welcome to your manufacturing unit", "Follow each block from the godown to the saw to finished slabs. Here is a quick look around."],
  jobwork: ["Welcome to your job work unit", "Take in customers’ blocks, cut them, send the slabs back and bill the work. Here is a quick look around."],
  depot: ["Welcome to your depot", "Keep your slab stock, sell from it and see who owes you. Here is a quick look around."],
  trade: ["Welcome to your import and export firm", "Track shipments, stock and sales in India and abroad. Here is a quick look around."],
  group: ["Welcome to all your firms", "See the stone, sales and dues of every firm together. Here is a quick look around."],
  other: ["Welcome to Sankhya OS", "Your stock, sales and dues in one place. Here is a quick look around."],
};

type Words = { icon: TourIcon; title: string; text: string; noCost?: string };
/** What each section of the menu is for, in the words of each business. */
const MENU: Record<string, { any: Words } & Partial<Record<Biz, Words>>> = {
  market: { any: { icon: "market", title: "Your marketplace page", text: "Show your stock to buyers online. You choose what is listed, and their enquiries come to you." } },
  inventory: {
    any: { icon: "stock", title: "Your stock", text: "Your blocks and slabs, with what is left to sell." },
    mine: { icon: "stock", title: "Your blocks", text: "Every block you cut, with its size, weight and photos. You see which ones are still at the mine." },
    unit: { icon: "stock", title: "Blocks and slabs", text: "Blocks waiting for the saw, and the slabs cut from them, lot by lot." },
    depot: { icon: "stock", title: "Your slab stock", text: "Every lot with its slabs, its rack and the sq ft left to sell." },
    trade: { icon: "stock", title: "Your stock", text: "Imported and local stone, with what is left to sell." },
    group: { icon: "stock", title: "All your stone", text: "Blocks and slabs of every firm, from the mine to the depot." },
  },
  unit: {
    any: { icon: "unit", title: "From block to slab", text: "See what is in the godown, what is on the saw and what has been cut. Enter the slabs here when a block is done." },
    jobwork: { icon: "jobwork", title: "Customers’ blocks", text: "Take in a customer’s block, enter the slabs cut, send them back and make the bill." },
  },
  jobout: { any: { icon: "jobwork", title: "Blocks sent for cutting", text: "See which blocks are with a job worker, for how many days, and which slabs have come back." } },
  trolley: { any: { icon: "trolley", title: "Trolley planner", text: "Pick the blocks and see which trolley each one goes on." } },
  stores: {
    any: { icon: "stores", title: "Blades, resin and spares", text: "Enter what you buy and what you issue. You see what is left and what is running low." },
    mine: { icon: "stores", title: "Diesel, wire and spares", text: "Enter what you buy and what you issue. You see what is left and what is running low." },
  },
  labour: { any: { icon: "labour", title: "Labour", text: "Mark who came to work each day. The days add up for the month by themselves." } },
  purchases: {
    any: { icon: "buy", title: "Purchases", text: "Enter the blocks and slabs you buy. They are added to your stock." },
    unit: { icon: "buy", title: "Block purchases", text: "Enter a bill once with all its blocks. They go into your godown, ready for the saw." },
    trade: { icon: "buy", title: "Purchases and imports", text: "Enter an import with its BL, duty and port charges. The full cost of the stone is worked out for you.", noCost: "Enter the blocks and slabs you buy. They are added to your stock." },
  },
  sales: {
    any: { icon: "sale", title: "Sales", text: "Pick the customer and the exact slabs. The GST invoice is ready to print or send on WhatsApp." },
    mine: { icon: "sale", title: "Sell a block", text: "Pick the customer and the block. The GST invoice is ready to print or send on WhatsApp." },
    trade: { icon: "sale", title: "Sales in India and abroad", text: "Make a GST invoice for India or an export invoice, then print it or send it on WhatsApp." },
  },
  ledgers: { any: { icon: "money", title: "Who owes you", text: "See what each customer owes, and record the money when it comes in." } },
  parties: { any: { icon: "people", title: "Customers and suppliers", text: "Save each customer and supplier once. Their details then fill in on your bills." } },
};
/** The sections worth showing first in each business. */
const FIRST: Record<Biz, string[]> = {
  mine: ["inventory", "stores", "sales", "ledgers"],
  unit: ["inventory", "unit", "purchases", "sales"],
  jobwork: ["unit", "stores", "labour", "ledgers"],
  depot: ["market", "inventory", "purchases", "sales", "ledgers"],
  trade: ["market", "inventory", "purchases", "sales", "ledgers"],
  group: ["inventory", "unit", "purchases", "sales", "ledgers"],
  other: ["inventory", "unit", "purchases", "sales", "ledgers"],
};

/**
 * The first look round. `menu` is the person's menu in its own order, so the light moves down the screen.
 * `again`: they have had the welcome of another of their firms, so only what is different here is shown.
 */
export function welcomeTour(biz: Biz, menu: string[], again = false): Tour {
  let keys = menu.filter((k) => FIRST[biz].includes(k));
  // Someone with a few sections only (a store keeper, a supervisor) is shown the ones they have.
  if (keys.length < 2) keys = menu.filter((k) => k in MENU).slice(0, 5);
  const COMMON = ["market", "ledgers", "parties"];
  const [title, text] = WELCOME[biz];
  const steps: TourStep[] = [
    { icon: "wave", title, text },
    { at: ["firms"], icon: "firms", title: "Your firms", text: "Switch between your firms here. Each one keeps its own stock and invoices.", common: true },
    ...keys.map((k): TourStep => ({ at: [`nav-${k}`], ...(MENU[k][biz] ?? MENU[k].any), common: COMMON.includes(k) })),
    { at: ["dash-cards"], icon: "numbers", title: "Your numbers today", text: "Press any figure to open the list behind it.", common: true },
    { at: ["new-entry"], icon: "add", title: "Add a new entry", text: "Press + from any screen. It lists what you can add in this firm.", phoneOnly: true, common: true },
    { at: ["quick-tour"], icon: "help", title: "See a guide again", text: "Each section shows a short guide the first time you open it. Press Quick tour on any screen to see its guide again.", common: true,
      phone: { at: ["nav-more"], title: "Everything else is here", text: "The other sections, your team and settings are under More. So is Quick tour, to see any guide again." } },
  ];
  return { id: `welcome:${biz}`, steps: steps.filter((s) => !again || !s.common) };
}
export const isWelcome = (id: string) => id.startsWith("welcome:");

// ─── Section by section ───

type Section = { key: string; view: string; subs?: string[]; /** Shown once for each kind of business, as the steps differ. */ perBiz?: boolean; steps: TourStep[] };
const PLUS = ["new-entry"];

const SECTIONS: Section[] = [
  { key: "blocks", view: "inventory", subs: ["blocks"], perBiz: true, steps: [
    { at: ["flow"], icon: "stock", title: "Where your stone is", text: "Mine, unit and depot, with what each one holds now. Press one to open it.", phone: false, for: ["unit", "group", "depot", "trade", "other"] },
    { at: ["add-own"], icon: "add", title: "Add a block", text: "Press Block extracted when you cut a block and enter its size. The weight is worked out for you.", phone: { at: PLUS, text: "Press + and pick Block extracted. Enter the size and the weight is worked out for you." }, for: ["mine", "group", "other"] },
    { at: ["add-block"], icon: "add", title: "Add a block", text: "Press Create new block to put a block in stock without a purchase bill.", for: ["depot", "trade"] },
    { at: ["to-purchases"], icon: "buy", title: "Where blocks come from", text: "Enter the blocks you buy under Purchases. They show here once the bill is saved.", phone: false, for: ["unit"] },
    { at: ["row"], icon: "list", title: "Open a block", text: "Press a block to see its papers and history. Press Dispatch to send it for cutting or to sell it.", for: ["mine"] },
    { at: ["row"], icon: "cut", title: "Put a block on the saw", text: "Press Start cutting on a block when it goes to the saw. Press the block itself to see its papers and history.", for: ["unit"] },
    { at: ["row"], icon: "list", title: "Open a block", text: "Press a block to see its papers, its size and every step it went through.", for: ["depot", "trade", "group", "other"] },
    { at: ["add-lots"], icon: "add", title: "Enter the slabs", text: "When a block is cut, press Create lots and enter the slabs you got.", phone: false, for: ["unit", "group", "other"] },
    { at: ["tabs"], icon: "money", title: "What a tonne costs", text: "Enter diesel, wire and labour under Extraction costs. Cost per tonne is worked out from them.", phone: { text: "Enter diesel, wire and labour under Extraction costs." }, for: ["mine"] },
    { at: ["import"], icon: "upload", title: "Have a list already?", text: "Fill in the Excel template once and bring in all your stock together.", phone: false },
  ] },
  { key: "slabs", view: "inventory", subs: ["slabs"], perBiz: true, steps: [
    { at: ["add"], icon: "add", title: "Add slabs", text: "Press Create new slab and enter the quality, size and number of slabs. The sq ft is worked out for you.", phone: { at: PLUS, text: "Press + and pick Create new slab. Enter the size and number, and the sq ft is worked out for you." }, for: ["depot", "trade", "other"] },
    { at: ["tabs"], icon: "list", title: "By lot or by slab", text: "See your stock lot by lot, or every single slab. Reserved shows what is held for a customer." },
    { at: ["row"], icon: "stock", title: "Open a lot", text: "Press a lot to see where it came from, what was sold and what is left." },
    { at: ["share"], icon: "share", title: "Send it to dealers", text: "Make a catalogue of your stock and send it on WhatsApp." },
    { at: ["count"], icon: "count", title: "Count your stock", text: "Count what is on the racks and compare it with what is on record.", phone: false, for: ["unit", "group"] },
    { at: ["import"], icon: "upload", title: "Have a list already?", text: "Fill in the Excel template once and bring in all your stock together.", phone: false, for: ["depot", "trade", "other"] },
  ] },
  { key: "gallery", view: "inventory", subs: ["gallery"], steps: [
    { at: ["tabs"], icon: "photo", title: "Photos of your stock", text: "Blocks, lots and slabs each have their own photos here." },
    { at: ["add"], icon: "upload", title: "Add photos", text: "Take a photo or pick many at once. Each one is saved with its block, lot or slab." },
    { at: ["share"], icon: "share", title: "Send a catalogue", text: "Save your stock with its photos as a PDF and send it to buyers." },
  ] },
  { key: "find", view: "inventory", subs: ["find"], steps: [
    { at: ["stock-photos"], icon: "photo", title: "Photos come first", text: "Only stock with a photo can be found. Add the photos in the Gallery." },
    { at: ["shots"], icon: "upload", title: "Add the buyer’s photos", text: "Upload 2 or 3 photos of the stone the buyer wants. WhatsApp photos are fine." },
    { at: ["run"], icon: "find", title: "Find the match", text: "You see the closest stock and how much of it is left. Check it by eye before you promise it to anyone." },
  ] },
  { key: "cutplan", view: "inventory", subs: ["cutplan"], steps: [
    { at: ["size"], icon: "stock", title: "Pick a block", text: "Choose a block from your stock or type its size." },
    { at: ["result"], icon: "numbers", title: "What the block will give", text: "The number of slabs, their size and the total sq ft change as you change the cut." },
    { at: ["preview"], icon: "cut", title: "See the slabs", text: "Turn the block, cut it open and download the picture for your buyer." },
  ] },
  { key: "floor", view: "unit", subs: ["floor"], steps: [
    { at: ["chain"], icon: "unit", title: "Follow the stages", text: "Godown, Processing and Slabs, with how many are at each one. Press a stage to see what is there." },
    { at: ["add-buy"], icon: "buy", title: "Bring in a block", text: "Press New purchase to enter the blocks you bought. They wait in the godown until you cut them.", phone: false },
    { at: ["row"], icon: "cut", title: "Move a block forward", text: "Press the button on a block when it reaches the next stage." },
    { at: ["add-lots"], icon: "add", title: "Enter the slabs", text: "When a block is cut, press Create lots and enter the slabs you got.", phone: false },
    { at: ["add-job"], icon: "jobwork", title: "Cutting for a customer?", text: "Press New job order. The customer’s block joins the same queue but stays out of your own stock.", phone: false },
  ] },
  { key: "efficiency", view: "unit", subs: ["efficiency"], steps: [
    { at: ["add"], icon: "add", title: "Record a saw run", text: "Enter the block that went in and the slabs that came out. Blocks cut through Create lots are added by themselves." },
    { at: ["targets"], icon: "settings", title: "Set a target", text: "Enter the sq ft per tonne you expect from each machine." },
    { at: ["machine"], icon: "chart", title: "Find a weak machine", text: "Each bar is one block. A red bar gave less slab than normal." },
  ] },
  { key: "jobwork", view: "unit", subs: ["jobwork"], steps: [
    { at: ["add"], icon: "add", title: "Take in a block", text: "Press New job order, then enter the customer, the cutting rate and the blocks that came." },
    { at: ["tabs"], icon: "list", title: "Follow the orders", text: "Ready to send shows slabs waiting to go back. Bills shows what you have billed for cutting." },
    { at: ["row"], icon: "jobwork", title: "Open an order", text: "Enter the slabs cut, send them back with a challan and make the bill, all from here." },
  ] },
  { key: "jobout", view: "jobout", steps: [
    { at: ["tabs"], icon: "jobwork", title: "Where each block is", text: "Ready to send, at a job worker, or done. Press one to see those blocks." },
    { at: ["send"], icon: "trolley", title: "Send blocks for cutting", text: "Tick the blocks going on one truck, then press Send." },
    { at: ["tabs"], icon: "stock", title: "When the slabs come back", text: "Open At job worker and press Slabs in on the block. The slabs go into your stock." },
  ] },
  { key: "trolley", view: "trolley", steps: [
    { at: ["trolleys"], icon: "trolley", title: "Add your trolley", text: "Enter its floor size and the most weight it can carry, once." },
    { at: ["blocks"], icon: "list", title: "Pick the blocks", text: "Tick the blocks you want to load." },
    { at: ["run"], icon: "cut", title: "Plan the loading", text: "You see how many trolleys you need and where each block goes." },
  ] },
  { key: "stores", view: "stores", steps: [
    { at: ["receive"], icon: "buy", title: "Goods in", text: "Press Received when a bill comes. Use New item for something not on the list yet.", phone: { at: PLUS, title: "Goods in and out", text: "Press + to enter what came in or what you issued." } },
    { at: ["issue"], icon: "stores", title: "Goods out", text: "Press Issue when something goes to a machine or to the mine.", phone: false },
    { at: ["row"], icon: "count", title: "What is left", text: "Lasts shows how many days the stock will do. Items running low turn red." },
  ] },
  { key: "labour", view: "labour", steps: [
    { at: ["worker", "worker-first"], icon: "people", title: "Add your workers", text: "Enter each person once with their name, trade and wage." },
    { at: ["tabs"], icon: "labour", title: "Mark the day, see the month", text: "Mark attendance every day. Monthly register adds up the days for each worker." },
    { at: ["mark-all"], icon: "count", title: "Mark the rest in one go", text: "Mark who is absent first, then press this to mark everyone else present." },
  ] },
  { key: "purchases", view: "purchases", perBiz: true, steps: [
    { at: ["add"], icon: "add", title: "Enter a purchase", text: "Press New purchase, pick the supplier and add every block on the bill.", phone: { at: PLUS, text: "Press + and pick New purchase. Then pick the supplier and add what is on the bill." } },
    { at: ["add-slabs"], icon: "add", title: "Enter a purchase", text: "Press Slabs bought, pick the supplier and enter the slabs on the bill.", phone: false },
    { at: ["tabs"], icon: "buy", title: "From India or imported", text: "Use Import for stone from abroad. It keeps the BL, duty and port charges with the bill.", for: ["mine", "unit", "jobwork"] },
    { at: ["tabs"], icon: "buy", title: "Blocks or slabs", text: "Blocks go under Domestic or Import. Slabs bought from another unit go under Slabs bought.", for: ["depot", "trade", "group", "other"] },
    { at: ["row"], icon: "list", title: "Open a bill", text: "Press a bill to change it, or to enter the weight received when the truck is weighed." },
  ] },
  { key: "sales", view: "sales", perBiz: true, steps: [
    { at: ["add"], icon: "sale", title: "Make an invoice", text: "Press New sale, pick the customer and the block, and enter the rate. GST is worked out for you.", phone: { at: PLUS, text: "Press + and pick New sale. Then pick the customer and the block." }, for: ["mine"] },
    { at: ["add"], icon: "sale", title: "Make an invoice", text: "Press New sale, pick the customer, tick the slabs and enter the rate. GST is worked out for you.", phone: { at: PLUS, text: "Press + and pick New sale. Then pick the customer and tick the slabs." }, for: ["unit", "jobwork", "depot", "trade", "group", "other"] },
    { at: ["tabs"], icon: "list", title: "Start with a quotation", text: "Send a quotation first, then turn it into an invoice when the buyer agrees." },
    { at: ["payment"], icon: "money", title: "See who has not paid", text: "Choose Due or Overdue to see only those invoices." },
  ] },
  { key: "ledgers", view: "ledgers", subs: ["customer"], steps: [
    { at: ["add"], icon: "money", title: "Record money received", text: "Press Record receipt, pick the customer and enter the amount." },
    { at: ["row"], icon: "list", title: "Open an account", text: "Press a name to see every bill and payment in one statement." },
    { at: ["tabs"], icon: "numbers", title: "Bank and cash dues", text: "Bank and cash are kept apart. Bank + cash shows both together." },
  ] },
  { key: "payable", view: "ledgers", subs: ["supplier", "vendor", "transporter", "factory"], steps: [
    { at: ["add"], icon: "money", title: "Record what you paid", text: "Press Record payment, pick the name and enter the amount." },
    { at: ["row"], icon: "list", title: "Open an account", text: "Press a name to see every bill and payment in one statement." },
  ] },
  { key: "parties", view: "parties", subs: ["customer", "supplier", "vendor", "transporter"], steps: [
    { at: ["add"], icon: "people", title: "Save each name once", text: "Enter the name, phone and GSTIN. They then fill in on your bills." },
    { at: ["import"], icon: "upload", title: "Have a list in Excel?", text: "Fill in the template and add them all together.", phone: false },
  ] },
  { key: "tally", view: "tally", steps: [
    { at: ["tabs"], icon: "tally", title: "Work with Tally", text: "Export to Tally makes a file of your invoices to import there. Connect Tally brings its figures here." },
  ] },
  { key: "team", view: "team", steps: [
    { at: ["add"], icon: "team", title: "A login for each person", text: "Press Add person and pick a role, such as sales or accountant. Each one sees only what you allow." },
    { at: ["roles"], icon: "list", title: "Compare the roles", text: "See what each role can open before you choose one." },
  ] },
  { key: "settings", view: "settings", subs: ["company"], steps: [
    { at: ["company"], icon: "settings", title: "Your company details", text: "The name, GSTIN and address print on your invoices, so fill these in first." },
    { at: ["firms-list"], icon: "firms", title: "More than one firm?", text: "Add your mine, unit and depot as firms, each with its own GSTIN and invoice numbers." },
    { at: ["save"], icon: "save", title: "Save your changes", text: "Press Save settings when you are done." },
  ] },
];

/** The short guide of a section, in the words of this business. Null where a section has none. */
export function sectionTour(view: string, sub: string, biz: Biz): Tour | null {
  const s = SECTIONS.find((x) => x.view === view && (!x.subs || x.subs.includes(sub)));
  if (!s) return null;
  return { id: s.perBiz ? `${s.key}:${biz}` : s.key, steps: s.steps.filter((x) => !x.for || x.for.includes(biz)) };
}

/** A step as said to this person: on a phone or not, with or without costs. Null when it is not for them. */
export function sayStep(s: TourStep, phone: boolean, costs: boolean): TourStep | null {
  if (phone ? s.phone === false : s.phoneOnly) return null;
  const p = phone && s.phone ? s.phone : {};
  return { ...s, text: !costs && s.noCost ? s.noCost : s.text, ...p };
}

/** Every text a tour can show, for the Hindi check. */
export function tourTexts(): string[] {
  const out = new Set<string>();
  const add = (s: TourStep) => { for (const t of [s.title, s.text, s.noCost, ...(s.phone ? [s.phone.title, s.phone.text] : [])]) if (t) out.add(t); };
  const all = Object.keys(MENU);
  for (const b of BIZ) { welcomeTour(b, all).steps.forEach(add); all.forEach((k) => welcomeTour(b, [k]).steps.forEach(add)); }
  for (const s of SECTIONS) s.steps.forEach(add);
  return [...out];
}

// ─── Who gets it by itself, and what they have seen ───

/** A person is new for this many days: after that the guides open only from Quick tour. */
export const NEW_DAYS = 30;
export const isNewUser = (since: string | undefined, now = Date.now()) => {
  if (!since) return true;
  const t = new Date(since).getTime();
  return !isFinite(t) || now - t < NEW_DAYS * 864e5;
};

/** What this person has seen on this device. `closed` counts guides shut half way: after two, no more open by themselves. */
export type Seen = { done: string[]; closed: number };
export const MAX_CLOSED = 2;
export const readSeen = (raw: string | null): Seen => {
  try { const x = JSON.parse(raw || "null"); return { done: Array.isArray(x?.done) ? x.done.filter((d: unknown) => typeof d === "string") : [], closed: Number(x?.closed) || 0 }; } catch { return { done: [], closed: 0 }; }
};
/** After a guide ends: `finished` false when it was shut before its last card. */
export const markSeen = (s: Seen, id: string, finished: boolean): Seen => ({ done: s.done.includes(id) ? s.done : [...s.done, id], closed: finished ? 0 : s.closed + 1 });

/** The guide to open by itself on this screen, if any. Sections wait until the welcome is over. */
export function dueTour(seen: Seen, view: string, sub: string, biz: Biz, menu: string[]): Tour | null {
  if (seen.closed >= MAX_CLOSED) return null;
  const welcomed = seen.done.some(isWelcome);
  if (view === "overview") {
    const t = welcomeTour(biz, menu, welcomed);
    return seen.done.includes(t.id) ? null : t;
  }
  if (!welcomed) return null;
  const t = sectionTour(view, sub, biz);
  return t && !seen.done.includes(t.id) ? t : null;
}
