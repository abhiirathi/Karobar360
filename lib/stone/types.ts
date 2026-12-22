// Natural Stones workspace — data model.
// Units follow how Kishangarh trades: blocks by tonne (domestic) or CBM (imported), slabs by sq ft.

export type StoneType = "marble" | "granite" | "sandstone" | "quartzite" | "onyx" | "other";
export type Site = "mine" | "unit" | "depot";
export type BlockSource = "own_mine" | "purchase" | "import";
/** A block sits in a godown, is issued for processing, comes out as lots, or is sold as it is. Quarry blocks stay at the mine until sold. */
export type BlockStatus = "at_mine" | "godown" | "processing" | "processed" | "sold" | "written_off";
export type Grade = "A" | "B" | "C" | "Commercial";
export type RateBasis = "tonne" | "cbm";

export type PartyKind = "customer" | "supplier" | "vendor" | "transporter" | "quality" | "mine" | "godown" | "factory" | "jobworker";

/** A master record: customer, block supplier, vendor, transporter, factory, godown, stone quality or own mine. */
export interface Party {
  id: string;
  kind: PartyKind;
  name: string; // person / proprietor
  company: string;
  gstin: string;
  pan: string;
  phone: string;
  whatsapp: string;
  email: string;
  billing: string; // street / area
  city: string;
  state: string; // state code, e.g. "08"; "96" for a customer outside India
  pincode: string;
  intl?: boolean; // customer or supplier outside India (export sales)
  country?: string;
  shipping: string;
  contact: string;
  creditDays: number;
  creditLimit: number;
  bank: string;
  notes: string;
  createdAt: string;
  mines?: string[]; // block supplier's quarries
  leaseNo?: string; // own mine
  stoneType?: StoneType; // quality
  jwBasis?: JwBasis; // job worker: how they usually charge
  jwRate?: number; // job worker: usual rate, ₹
  ownFirm?: string; // this customer is one of our own firms (firm id; "_self" = our own unit in the same firm), for invoices to ourselves
}

export interface Block {
  id: string;
  no: string; // block number as marked at the quarry
  variety: string;
  aliases?: string[]; // other names this stone is sold by (lib/stone/aliases.ts). Added Dec 2026
  stoneType: StoneType;
  source: BlockSource;
  direct?: boolean; // added straight into distribution stock, without a supplier bill (lib/stone/directblock.ts). Added Dec 2026
  supplierId: string;
  mine: string; // quarry / mine name
  leaseNo: string;
  date: string; // dispatch or purchase date
  l: number; // cm
  w: number;
  h: number;
  tonnes: number; // weighbridge net at our gate
  billedTonnes: number; // as per supplier bill / rawanna
  weighSlip: string;
  /** Gross and tare in kg, from the weighbridge connector or typed in. */
  weigh?: { gross?: number; tare?: number; grossAt?: string; tareAt?: string; source: "weighbridge" | "manual"; device?: string };
  rate: number; // ₹ per tonne or per CBM
  rateBasis: RateBasis;
  royalty: number; // ₹
  dmft: number; // ₹
  eRawanna: string;
  ewayBill: string;
  invoiceNo: string;
  vehicleNo: string;
  driver: string;
  driverPhone: string;
  transporterId: string;
  freight: number; // ₹ share for this block
  freightIncl?: boolean; // no separate freight: delivered price (FOR) or the seller paid it
  loading: number; // crane / hydra / loading-unloading ₹
  otherCost: number;
  importCost: number; // landed import cost when it came on a shipment
  shipmentId: string;
  grade: Grade;
  defects: string;
  photos: string[];
  status: BlockStatus;
  godown?: string; // which godown it lies in, from Masters → Godowns
  factory?: string; // name of the factory the block is lying at
  factoryId?: string; // its record in Masters → Factories
  processOn?: string; // date it was issued for processing
  receivedOn: string;
  damageAlloc: number; // ₹ added by damage spreads
  notes: string;
  firmId?: string; // firm holding the block now; empty = the first firm
  trail?: Transfer[]; // moves between the group's firms, oldest first
  purchaseId?: string; // blocks entered together on one purchase bill
  imp?: ImportBill; // import purchase: BL, CIF and charges of the whole bill
  jw?: BlockJobWork; // sent to an outside job worker for cutting (depot)
  cutPhotos?: BlockPhotos; // real photos of the block and its faces, for the Cut planner
  market?: import("@/lib/market/types").MarketItem; // marketplace choices for this block. Added Dec 2026
}

// ─── Real photos of a block, for the Cut planner (lib/stone/blockphotos.ts) ───

/** A face of the block as seen standing in front of its long side. */
export type FaceKey = "front" | "top" | "right" | "left" | "back" | "bottom";
/** A point on a photo, 0–1 from its left and its top. */
export type PhotoPt = [number, number];
export interface FacePhoto {
  src: string; // "file:<id>" in a company account
  quad: PhotoPt[]; // the face's corners: top left, top right, bottom right, bottom left
}
export interface WholePhoto {
  src: string;
  end: "right" | "left"; // which end shows beside the front
  top: boolean; // the top can be seen
  pts: PhotoPt[]; // the block's seven corners, in the order of startCorners()
}
export interface BlockPhotos {
  whole?: WholePhoto;
  faces?: Partial<Record<FaceKey, FacePhoto>>;
}

// ─── Job work out: the depot sends its own block to an outside cutter and gets slabs back ───
// The block stays ours; the cutting charge and every cost of the job go into the cost of the slabs that come back.

/** How the job worker charges: per sq ft of good slabs, per tonne of block, or a lump sum for the block. */
export type JwBasis = "sqft" | "tonne" | "lump";

/** One truck of slabs back from the job worker. Each trip becomes a lot in the depot. */
export interface JwInward {
  id: string;
  date: string;
  slabs: number; // good slabs
  sqft: number; // good slabs, sq ft
  thicknessMm: number;
  finish: string;
  grade: Grade;
  broken: number; // broken pieces that came back
  vehicleNo: string;
  lotId: string; // lot made from this trip
  note: string;
  truckId?: string; // set when one truck brought several sizes: one entry (and lot) per size, same truckId
}

/** A cost of the job other than cutting: resin, polish, netting, freight back, loading. */
export interface JwCost {
  label: string;
  amount: number; // ₹
}

export interface BlockJobWork {
  workerId: string; // Masters → Job workers
  workerBlockNo?: string; // the job worker's own number for this block (required when sending since Dec 2026)
  sentOn: string;
  vehicleNo: string;
  freightOut: number; // ₹, depot to job worker
  basis: JwBasis;
  rate: number; // ₹ per sq ft, per tonne, or the lump sum
  thicknessMm: number; // thickness asked for
  finish: string;
  costs: JwCost[];
  inwards: JwInward[];
  closedOn?: string; // all slabs received; the block is then processed
  note: string;
}

export interface ImportCharge {
  label: string;
  amount: number; // ₹
  note: string;
}

/** BL, CIF value and extra charges of one import purchase, copied on each of its blocks. */
export interface ImportBill {
  blNo: string;
  blDate: string;
  vessel: string;
  port: string;
  cif: number; // ₹, CIF value of the whole bill
  charges: ImportCharge[];
}

/** A move of a block or lot from one firm of the group to another. */
export interface Transfer {
  date: string;
  from: string; // firm id
  to: string;
  doc: string; // delivery challan or invoice no.
  value: number; // ₹ transfer value, 0 if not billed
  note: string;
  vehicleNo?: string;
  eRawanna?: string; // rawanna for the move out of the quarry
  freight?: number; // ₹ freight of this move, added to the block's cost
  ewayBill?: string; // e-way bill for the move, when its value is over ₹50,000
  slabs?: number; // slabs sent, when only part of a lot moved
}

export type FirmKind = "mine" | "processing" | "jobwork" | "distribution" | "trade" | "other";

/** One company of the group: its own GSTIN, invoices and sections. */
export interface Firm {
  id: string;
  name: string;
  kind: FirmKind;
  gstin: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  invoicePrefix: string;
  firstInvoiceNo?: string; // this firm's first invoice no.; its later invoices follow it
  logo?: string; // this firm's own logo (small data URL); without one it uses the company's
  /** This firm's own marketplace page. Added Dec 2026. */
  market?: import("@/lib/market/types").MarketSettings;
  modules: Modules;
}

// "stores" is never entered by hand: it is what the store issued to the quarry.
export type MineCostCat = "diesel" | "power" | "wire" | "machine" | "consumables" | "labour" | "tools" | "maintenance" | "loading" | "royalty" | "rent" | "other" | "stores";

export interface MineCost {
  id: string;
  date: string;
  mine: string;
  cat: MineCostCat;
  machine: string;
  qty: number;
  unit: string;
  rate: number;
  amount: number;
  note: string;
  firmId?: string;
  vendorId?: string; // machine owner, diesel pump, wire supplier
  billNo?: string;
}

export interface SawJob {
  id: string;
  blockId: string;
  machine: string;
  startedOn: string;
  finishedOn: string;
  thicknessMm: number;
  slabs: number;
  slabL: number; // cm average
  slabW: number;
  sqft: number;
  rejectSqft: number;
  hours: number;
  power: number;
  blades: number;
  resin: number;
  netting: number;
  polishing: number;
  labour: number;
  other: number;
  finish: string;
  grade: Grade;
  lotId: string;
  firmId?: string;
  /** Who ran the saw. Added Dec 2026; for Manufacturing unit → Machines. */
  operator?: string;
}

/**
 * One block through one machine, typed in on Manufacturing efficiency: the block that went in and the slabs that
 * came out. Only for measuring the machine; it never touches stock, costs or lots (Create lots does that).
 */
export interface SawRun {
  id: string;
  date: string; // finished on
  machine: string;
  blockId?: string; // our block, when picked from the list
  blockNo: string;
  variety: string;
  stoneType?: StoneType;
  l: number; // block size, cm
  w: number;
  h: number;
  tonnes: number;
  thicknessMm: number;
  slabs: number; // good slabs
  slabL: number; // average good slab, cm
  slabW: number;
  sqft: number; // good slabs, sq ft
  brokenSqft: number; // broken or rejected on the saw
  hours?: number;
  operator?: string;
  note?: string;
  firmId?: string;
}

/** A machine's own figures, for measuring it: the width its blade or wire takes, and the output the owner expects. */
export interface MachineInfo {
  kerfMm?: number; // cut width; unset = 5 mm
  target?: number; // expected sq ft of good slab per tonne; unset = learnt from its own runs
}

export interface SlabLot {
  id: string;
  lotNo: string;
  blockId: string;
  shipmentId: string;
  variety: string;
  aliases?: string[]; // the lot's own alias names; it also goes by its block's. Added Dec 2026
  stoneType: StoneType;
  thicknessMm: number;
  finish: string;
  grade: Grade;
  pieces: number;
  sqft: number; // produced / received
  available: number; // sq ft in stock
  kgSqft?: number; // weight per sq ft, when the lot was weighed; else worked out from thickness. Added Dec 2026
  cost: number; // total ₹ cost of the lot (block + processing + transfers)
  listRate: number; // ₹ per sq ft
  site: Site;
  location: string; // rack / A-frame
  createdAt: string;
  // Bought as slabs from a domestic supplier (traders and distributors)
  source?: "own" | "purchase" | "import";
  supplierId?: string;
  invoiceNo?: string;
  gstRate?: number;
  buyValue?: number; // slab value on the supplier's bill, before freight
  photos?: string[];
  catalogue?: boolean; // show in the dealer catalogue
  note?: string;
  slabs?: Slab[]; // every slab in the lot, when tracked one by one
  firmId?: string;
  trail?: Transfer[];
  reserves?: Reservation[]; // slabs kept aside for customers, one entry per customer
  adjust?: StockAdjust[]; // stock corrected by hand or by a physical count, oldest first
  market?: import("@/lib/market/types").MarketItem; // marketplace choices for this lot. Added Dec 2026
}

/** A correction to a lot's stock: slabs found that were never recorded, or recorded slabs not in the yard. */
export interface StockAdjust {
  id: string;
  date: string;
  slabs: number; // + found, − short
  sqft: number; // + / −
  reason: string; // why it was not recorded, or where it went
  by: string; // who counted
  countId?: string; // the physical count it came from
  slabIds?: string[]; // slabs added or marked missing
}

/** One lot on a physical count: what the tool expects and what was found in the yard. */
export interface CountLine {
  lotId: string;
  expSlabs: number;
  expSqft: number;
  state: "pending" | "ok" | "diff";
  found?: number; // slabs found (or sq ft when the lot has no slab count)
  seen?: string[]; // slabs ticked one by one, when the lot tracks single slabs
  reason?: string;
  note?: string;
}

/** A physical stock count of slab lots in the yard: tick what is there, note what differs, add what is missing. */
export interface StockCount {
  id: string;
  no: string;
  date: string;
  by: string; // who is counting
  site: "all" | "depot" | "unit";
  lines: CountLine[];
  added: string[]; // lots added during the count (found in the yard, not in the tool)
  closedOn?: string;
  note: string;
  firmId?: string;
}

/** Slabs of a lot a customer has picked and will lift later. Kept for them until billed or released, even after the till date. */
export interface Reservation {
  id: string;
  customerId: string;
  slabIds: string[];
  on: string; // date reserved
  till: string; // reserved till; after it the reservation shows as expired but still holds the slabs
  rate: number; // agreed ₹ per sq ft, filled into the invoice
  advance?: number; // advance taken, ₹ (a note, not a payment entry)
  note?: string;
  by?: string; // who reserved
}

export type SlabStatus = "stock" | "sold" | "broken" | "missing";

/** One physical slab cut from a block. Its lot is the SlabLot that holds it. */
export interface Slab {
  id: string;
  no: string; // block no / running number, e.g. BL-001/07
  blockId: string;
  l: number; // cm
  w: number; // cm
  sqft: number;
  grade: Grade;
  status: SlabStatus;
  saleId?: string;
  note?: string;
  photos?: string[]; // this slab's own photos (gallery); "file:<id>" in a company account
}

export interface DamageLine {
  blockId: string;
  loss: number;
  writeOff: boolean;
}

export interface DamageEvent {
  id: string;
  date: string;
  vehicleNo: string;
  cause: string;
  lines: DamageLine[];
  extra: number; // crane, re-loading, repair
  recovery: number; // from transporter / insurance
  basis: "tonne" | "cbm" | "value" | "equal"; // equal: a block marked defective in stock, its cost shared block by block
  spreadIds: string[];
  alloc: Record<string, number>;
  firmId?: string;
  statusBefore?: BlockStatus; // a defective block: where it was before it was written off
}

export interface Container {
  no: string;
  seal: string;
  size: string;
  grossKg: number;
}

export type ShipStatus = "booked" | "sailing" | "at_port" | "customs" | "cleared" | "received";

export interface Shipment {
  id: string;
  dir: "import" | "export";
  kind: "blocks" | "slabs";
  partyName: string; // overseas supplier or buyer
  country: string;
  variety: string;
  stoneType: StoneType;
  blNo: string;
  blDate: string;
  line: string; // shipping line
  vessel: string;
  voyage: string;
  pol: string;
  pod: string;
  containers: Container[];
  pieces: number; // blocks or slabs/bundles
  tonnes: number;
  cbm: number;
  sqm: number;
  thicknessMm: number;
  cifUsd: number;
  fx: number;
  beNo: string; // bill of entry / shipping bill
  beDate: string;
  duty: number; // customs duty paid ₹ (not creditable)
  igst: number; // creditable
  cha: number;
  port: number;
  inland: number;
  eta: string;
  arrived: string;
  freeDays: number;
  status: ShipStatus;
  // Trade terms. On FOB imports (and CIF exports) we book the ship ourselves, so freight and insurance are ours.
  terms?: "FOB" | "CIF";
  fobUsd?: number;
  freightUsd?: number; // ocean freight paid to the line or forwarder
  insuranceUsd?: number;
  forwarder?: string; // freight forwarder or shipping line we booked with
  bookingNo?: string;
  blFile: { name: string; data: string } | null;
  notes: string;
  receivedIds: string[];
  firmId?: string;
}

export interface SaleLine {
  lotId: string; // slab lot, or "" when a block is sold
  blockId?: string; // rough block sold as it is (quarries and traders)
  sqft: number; // quantity: sq ft for slabs, tonnes for blocks
  rate: number;
  slabIds?: string[]; // the exact slabs sold from the lot
  measured?: boolean; // sq ft typed at the sale (billed); the picked slabs' own sq ft still leave stock
  tonnes?: number; // slabs sold by weight: billed tonnes, with rate in ₹ per tonne (sq ft still leaves stock)
  actualRate?: number; // the rate actually agreed, per the same unit; (actual − billed) × quantity is the cash part, kept in the customer's cash dues and never on the bill
}

export interface Sale {
  id: string;
  invoiceNo: string;
  date: string;
  customerId: string;
  lines: SaleLine[];
  freight: number;
  vehicleNo: string;
  ewayBill: string;
  gstRate: number;
  hsn: string;
  paid: boolean;
  paidOn?: string; // date full payment was received
  notes: string;
  irn?: string; // e-invoice reference number from the IRP
  ackNo?: string;
  ackDate?: string;
  distanceKm?: number; // for the e-way bill
  transporterId?: string;
  lut?: boolean; // export under LUT / bond, without paying IGST
  port?: string; // port of loading, for exports
  sbNo?: string; // shipping bill no., for exports
  firmId?: string; // firm that billed the sale
  toFirm?: string; // billed to one of our own firms (firm id; "_self" = our own unit in the same firm): blocks move there instead of leaving
  freightBy?: "us" | "customer"; // customer = their own vehicle / ex-works, so no freight on the bill
}

/** A price offered for a few days (lib/stone/quotes.ts). It holds no stock; `saleId` is the invoice it became. Added Dec 2026. */
export interface Quote {
  id: string;
  no: string;
  date: string;
  till: string; // valid till
  customerId?: string; // when the buyer is in Masters
  to: { name: string; company?: string; phone: string; email?: string; city: string; state: string; gstin?: string };
  lines: SaleLine[];
  freight: number;
  gstRate: number;
  hsn: string;
  notes: string;
  terms: string;
  status: "draft" | "sent" | "billed" | "lost";
  sentAt?: string; // ISO time
  said?: { name: string; spec: string }[]; // how each line read when saved, for when its lot is cleared later
  leadId?: string; // the marketplace enquiry it answers
  saleId?: string;
  firmId?: string;
  by?: string;
}

export type StoreCat = "epoxy" | "resin" | "polish" | "abrasive" | "blades" | "netting" | "chemicals" | "fuel" | "spares" | "packing" | "other";

/** Consumables and stores: epoxy, resin, polishing powder, abrasives, blades, wire, spares, packing, diesel. */
export interface StoreItem {
  id: string;
  name: string;
  cat: StoreCat;
  unit: string; // kg, L, pcs, m, sq m, set
  minQty: number; // reorder level
  rate: number; // last purchase rate, ₹ per unit
  location: string;
  notes: string;
  vendorId?: string; // usual vendor, from Masters
}

export interface StoreMove {
  id: string;
  itemId: string;
  date: string;
  kind: "in" | "out" | "adjust";
  qty: number; // in/out are positive; adjust is + or −
  rate: number; // ₹ per unit on the bill (in)
  supplierId?: string;
  billNo?: string;
  gstRate?: number;
  usedFor?: string; // machine, line or job
  note: string;
}

export interface Stores {
  items: StoreItem[];
  moves: StoreMove[];
}

export interface Modules {
  stores: boolean; // consumables and stores
  quarry: boolean; // own or leased quarry
  buyBlocks: boolean; // buys blocks from quarries and traders
  processing: boolean; // gang saw / cutter / resin line
  imports: boolean;
  exports: boolean;
  trading: boolean; // buys slabs and resells
  depot: boolean; // sells slabs from a depot or showroom
  jobwork?: boolean; // cuts customers' own blocks for a charge
  jwOut?: boolean; // sends its own blocks to an outside job worker; unset = on for a depot without its own unit
}

export interface TallySettings {
  company: string; // company name exactly as in Tally
  salesLedger: string;
  blockSalesLedger: string;
  purchaseLedger: string;
  freightLedger: string;
  cgstOut: string; sgstOut: string; igstOut: string;
  cgstIn: string; sgstIn: string; igstIn: string;
  blockGst: number; // GST on rough blocks bought
  storesLedger: string; // purchase ledger for consumables
  show: string[]; // Tally figures to show on the dashboard
  partyNames: Record<string, string>; // our party id → ledger name in Tally, when it differs
  firmCompany?: Record<string, string>; // firm id → company name in Tally
}

export interface StoneSettings {
  company: string;
  gstin: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  invoicePrefix: string;
  /** Company logo as a small data URL, printed on the PDF catalogue (Settings → Company → Logo). */
  logo?: string;
  firstInvoiceNo?: string; // first invoice no. the owner fed in; later invoices follow it
  firstBlockNo?: string; // first block no.; later blocks follow it (else each quality has its own series)
  royaltyPerTonne: number;
  dmftPct: number;
  density: number; // t per m³
  powerRate: number; // ₹/kWh
  sawKw: number; // gang saw connected load
  bladePerSqft: number;
  resinPerSqft: number;
  nettingPerSqft: number;
  polishPerSqft: number;
  labourPerSqft: number;
  ownMines: string[];
  machines: string[];
  /** Manufacturing efficiency: blade width and expected output per machine, by machine name. Added Dec 2026. */
  machineInfo?: Record<string, MachineInfo>;
  pincode?: string;
  modules?: Modules;
  firms?: Firm[]; // the companies of the group; the first one holds records with no firm set
  dashboard?: { hidden: string[]; order: string[]; kpis?: string[]; theme?: string; kpiStyle?: "classic" | "compact" | "bold" };
  catalogue?: { enabled: boolean; showRates: boolean; whatsapp: string; note: string };
  /** Marketplace: the company's public page and what of its stock is on it (lib/market/types.ts). Off unless switched on. Added Dec 2026. */
  market?: import("@/lib/market/types").MarketSettings;
  /** Terms printed on quotations, as last typed. */
  quoteTerms?: string;
  /** Settings → Menu: sections switched off for the whole company, e.g. "stores" or "inventory:gallery". */
  hiddenNav?: string[];
  /** Settings → Menu: sections that start switched off (MENU_OFF_BY_DEFAULT) and the company switched on, e.g. "trolley". */
  shownNav?: string[];
  /** Settings → Valuations and prices off: nobody in the company sees costs, stock value, prices, rates, amounts, ledgers or dues. */
  hideMoney?: boolean;
  /** The same switch for the pen drive edition. Each side keeps its own (often off on the web, on on the pen drive); both sync, each screen follows its own. */
  hideMoneyDrive?: boolean;
  /** The day this company started using Sankhya OS (yyyy-mm-dd). The "bring in your data" banner shows for 30 days from it. */
  startedOn?: string;
  /** Pen drive over its package: the firms the owner keeps in use (ids). The others are view only until renewal. */
  activeFirms?: string[];
  /** Settings → Ledgers: keep balances bill by bill, per kind of ledger. Off unless switched on. */
  billWise?: { customer?: boolean; supplier?: boolean; vendor?: boolean; transporter?: boolean; jobworker?: boolean; factory?: boolean };
  jobwork?: JobSettings;
  /** Email updates to the owner: overdue customers and a sales summary, each on its own schedule (lib/stone/reminders.ts). */
  reminders?: import("./reminders").Reminders;
  /** Trolley planner: the company's saw trolleys and trucks, with their floor size and limits (lib/stone/trolley.ts). Added Dec 2026. */
  trolleys?: import("./trolley").Trolley[];
  /** WhatsApp summary to the owner at 8 pm, with the insights picked (lib/stone/whatsapp.ts). */
  whatsapp?: import("./whatsapp").WhatsAppSettings;
  /** Optional clean-up of settled data. Off unless the owner switches it on. */
  purge?: {
    enabled: boolean;
    after: "paid" | "days"; // right after full payment, or N days after it
    days: number;
    stock?: boolean; // no longer used: the whole trail always goes with the invoices
  };
}

/** Attendance for one day: present, half day, absent. */
export type Mark = "P" | "H" | "A";

/** A worker on the labour list. The wage is hidden from people who may not see costs. */
export interface Worker {
  id: string;
  name: string;
  phone: string;
  trade: string; // gang saw operator, polisher, helper…
  site: string; // where they work: unit, mine, depot
  wageType: "day" | "month";
  rate: number; // ₹ per day, or ₹ per month
  joinedOn: string;
  active: boolean;
  notes: string;
  firmId?: string;
  /** Attendance by date (YYYY-MM-DD). */
  att?: Record<string, Mark>;
}

// ─── Ledgers: money received from and paid to parties ───

export type PayMode = "cash" | "bank" | "upi" | "cheque" | "other";
/** What a payment settles. Empty = on account, against the oldest bills. */
export type PayDoc = { kind: "sale" | "jobbill" | "purchase" | "slabbuy" | "jobout" | "freight" | "stores" | "minecost" | "manual"; id: string };
/** A ledger entry typed by hand: money moved, an opening balance, a bill not in Sankhya OS, or a credit / debit note. */
export type LedgerEntry = "payment" | "opening" | "bill" | "credit";

/** Money received from a customer (in) or paid to a supplier, transporter or job worker (out). */
export interface Payment {
  id: string;
  date: string;
  partyId: string;
  dir: "in" | "out";
  amount: number; // ₹
  mode: PayMode;
  ref: string; // cheque no., UTR, UPI ref
  doc?: PayDoc;
  note: string;
  by?: string; // who received or paid it
  firmId?: string;
  entry?: LedgerEntry; // unset = payment. opening and bill raise the balance; payment and credit lower it
  title?: string; // what a hand-typed bill or note is for
  advance?: boolean; // bill by bill: paid ahead of bills; settles only bills dated on or after it
  book?: "bank" | "cash"; // customers: the dues it belongs to (bank = billed amounts, cash = the cash part above the billed rate); unset = bank
}

export interface StoneDB {
  v: 1;
  settings: StoneSettings;
  parties: Party[];
  blocks: Block[];
  mineCosts: MineCost[];
  jobs: SawJob[];
  lots: SlabLot[];
  tally?: TallyData;
  tallyCfg?: TallySettings;
  stores?: Stores;
  damages: DamageEvent[];
  shipments: Shipment[];
  sales: Sale[];
  /** Labour list with daily attendance. Added Nov 2026; missing in older data. */
  labour?: Worker[];
  jobwork?: JobOrder[];
  /** Receipts and payments, for the ledgers. Added Nov 2026; missing in older data. */
  payments?: Payment[];
  /** Physical stock counts. Added Nov 2026; missing in older data. */
  counts?: StockCount[];
  /** Saw runs typed in on Manufacturing efficiency (block in, slabs out), not tied to a lot. Added Dec 2026; missing in older data. */
  sawRuns?: SawRun[];
  quotes?: Quote[];
}

// ─── Job work: cutting a customer's own block into slabs for a charge ───
// The block and its slabs stay the customer's property: they never enter our stock, costs or sales.

export type JobBlockStatus = "expected" | "in_yard" | "on_saw" | "cut" | "returned";

/** What came off the saw for one customer block. */
export interface JobCut {
  machine: string;
  /** Who ran the saw. Added Dec 2026. */
  operator?: string;
  startedOn: string;
  finishedOn: string;
  thicknessMm: number;
  finish: string;
  slabs: number; // good slabs
  sqft: number; // good slabs, sq ft
  slabL: number; // cm, average
  slabW: number;
  brokenSlabs: number; // broke or cracked while cutting
  brokenSqft: number;
  hours: number;
  note: string;
}

export interface JobBlock {
  id: string;
  no: string; // the customer's block mark
  variety: string;
  aliases?: string[]; // other names, as on our own blocks
  stoneType: StoneType;
  l: number; // cm
  w: number;
  h: number;
  tonnes: number;
  receivedOn: string;
  vehicleNo: string;
  challanNo: string; // the customer's delivery challan
  ewayBill: string;
  condition: string; // cracks, veins, chips seen on arrival
  photos: string[];
  cutPhotos?: BlockPhotos; // as on our own blocks, for the Cut planner
  status: JobBlockStatus;
  cut?: JobCut;
}

/** A charge on top of cutting: resin, polish, netting, edge cutting, loading. */
export interface JobExtra {
  label: string;
  basis: "sqft" | "slab" | "lump"; // per sq ft of good slabs, per good slab, or once per bill
  rate: number;
}

export interface JobDispatchLine {
  blockId: string;
  slabs: number; // good slabs sent
  sqft: number;
  broken: number; // broken pieces sent back
}

/** Delivery challan for slabs going back to the customer, or to whoever they name. */
export interface JobDispatch {
  id: string;
  no: string;
  date: string;
  vehicleNo: string;
  driver: string;
  driverPhone: string;
  transporterId: string;
  ewayBill: string;
  value: number; // value of the goods, for the challan and e-way bill
  shipTo: string; // "" = customer's own address
  offcuts: string; // off-cuts and waste sent back with this vehicle
  lines: JobDispatchLine[];
  /** The owner let it go although the customer had dues past credit. */
  release?: { by: string; reason: string; dues: number };
  notes: string;
}

export interface JobBillLine {
  kind: "cut" | "extra" | "rent" | "broken" | "other";
  label: string;
  qty: number;
  unit: string;
  rate: number;
  note?: string; // why: required for broken slabs and other manual charges
}

export interface JobBill {
  id: string;
  invoiceNo: string;
  date: string;
  blockIds: string[]; // blocks whose cutting this bill covers
  lines: JobBillLine[];
  gstRate: number;
  sac: string;
  paid: boolean;
  paidOn?: string;
  irn?: string;
  notes: string;
}

export interface JobOrder {
  id: string;
  no: string;
  date: string;
  customerId: string;
  thicknessMm: number;
  finish: string;
  instructions: string; // sizes, calibration, edges, anything the saw needs to know
  rate: number; // ₹ per sq ft of good slabs
  extras: JobExtra[];
  waste: "return" | "keep"; // off-cuts and waste go back, or stay with us
  freeDays: number; // days a block may wait at the unit without rent
  rentPerDay: number; // ₹ per block per day after that; 0 = no rent
  blocks: JobBlock[];
  dispatches: JobDispatch[];
  bills: JobBill[];
  closed: boolean;
  notes: string;
  firmId?: string;
}

export interface JobSettings {
  rate: number;
  gstRate: number;
  sac: string;
  freeDays: number;
  rentPerDay: number;
  extras: JobExtra[];
}

/** Figures pulled from the company's Tally by the connector. */
export interface TallyData {
  syncedAt: string;
  company: string;
  months: { m: string; sales: number; purchases: number; expenses: number }[];
  receivables: number;
  payables: number;
  cashBank: number;
  gstPayable: number;
  topDebtors: { name: string; amount: number }[];
  topCreditors: { name: string; amount: number }[];
  /** Every company that was open in Tally, when the connector sent more than one. */
  companies?: TallyData[];
  /** Windows computer the connector ran on. */
  computer?: string;
}
