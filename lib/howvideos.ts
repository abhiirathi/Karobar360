/**
 * The "How to use" clips: one short Hindi clip per section, filmed in the sample company (no customer data).
 * Files: /public/videos/<key>.mp4 with a <key>.webp cover. Order follows the app's menu.
 * `section` is the tag shown on the clip; `view` and `sub` are where its Open button goes.
 */
export type HowUnit = "mine" | "unit" | "depot";
export type HowVideo = { key: string; units: HowUnit[]; section: string[]; view: string; sub: string; title: string; time: string };

export const HOW_UNITS: { key: HowUnit; label: string }[] = [
  { key: "mine", label: "Mine" },
  { key: "unit", label: "Manufacturing unit" },
  { key: "depot", label: "Distribution depot" },
];

export const HOW_VIDEOS: HowVideo[] = [
  { key: "mine-dashboard", units: ["mine"], section: ["Dashboard"], view: "overview", sub: "", title: "The mine at a glance", time: "0:33" },
  { key: "unit-dashboard", units: ["unit"], section: ["Dashboard"], view: "overview", sub: "", title: "The unit at a glance", time: "0:32" },
  { key: "depot-dashboard", units: ["depot"], section: ["Dashboard"], view: "overview", sub: "", title: "The depot at a glance", time: "0:28" },
  { key: "mine-blocks", units: ["mine"], section: ["Inventory", "Blocks"], view: "inventory", sub: "blocks", title: "Add a block from the quarry", time: "0:38" },
  { key: "mine-costs", units: ["mine"], section: ["Inventory", "Blocks"], view: "inventory", sub: "blocks", title: "Extraction costs and cost per tonne", time: "0:31" },
  { key: "mine-dispatch", units: ["mine"], section: ["Inventory", "Blocks"], view: "inventory", sub: "blocks", title: "Send a block to the unit, or sell it", time: "0:31" },
  { key: "unit-blocks", units: ["unit"], section: ["Inventory", "Blocks"], view: "inventory", sub: "blocks", title: "From block to slabs: saw, then lots", time: "0:34" },
  { key: "depot-blocks", units: ["depot"], section: ["Inventory", "Blocks"], view: "inventory", sub: "blocks", title: "Create a block without a bill", time: "0:27" },
  { key: "unit-slabs", units: ["unit"], section: ["Inventory", "Slabs"], view: "inventory", sub: "slabs", title: "What a lot cost, and sending it to the depot", time: "0:28" },
  { key: "depot-new-slabs", units: ["depot"], section: ["Inventory", "Slabs"], view: "inventory", sub: "slabs", title: "Put slabs straight into stock", time: "0:28" },
  { key: "depot-slab-stock", units: ["depot"], section: ["Inventory", "Slabs"], view: "inventory", sub: "slabs", title: "Read the slab stock and count it", time: "0:30" },
  { key: "depot-reserve", units: ["depot"], section: ["Inventory", "Slabs"], view: "inventory", sub: "slabs", title: "Reserve slabs for a customer", time: "0:32" },
  { key: "dealer-catalogue", units: ["depot"], section: ["Inventory", "Slabs"], view: "inventory", sub: "slabs", title: "Send dealers a catalogue on WhatsApp", time: "0:31" },
  { key: "gallery-blocks", units: ["mine", "unit"], section: ["Inventory", "Gallery"], view: "inventory", sub: "gallery", title: "Photos of blocks, by block no.", time: "0:32" },
  { key: "gallery-slabs", units: ["unit", "depot"], section: ["Inventory", "Gallery"], view: "inventory", sub: "gallery", title: "Photos of lots and slabs", time: "0:31" },
  { key: "find-by-photo", units: ["mine", "unit", "depot"], section: ["Inventory", "Find by photo"], view: "inventory", sub: "find", title: "Find stock from a buyer's photo", time: "0:32" },
  { key: "cut-planner", units: ["mine", "unit", "depot"], section: ["Inventory", "Cut planner"], view: "inventory", sub: "cutplan", title: "How many slabs a block will give", time: "0:38" },
  { key: "unit-floor", units: ["unit"], section: ["Manufacturing unit", "Production floor"], view: "unit", sub: "floor", title: "Godown, processing, slabs", time: "0:32" },
  { key: "unit-efficiency", units: ["unit"], section: ["Manufacturing unit", "Manufacturing efficiency"], view: "unit", sub: "efficiency", title: "Which machine is giving less slab", time: "0:32" },
  { key: "unit-job-order", units: ["unit"], section: ["Manufacturing unit", "Job work"], view: "unit", sub: "jobwork", title: "Take in a customer's block", time: "0:33" },
  { key: "unit-job-bill", units: ["unit"], section: ["Manufacturing unit", "Job work"], view: "unit", sub: "jobwork", title: "Send the slabs back and bill the cutting", time: "0:37" },
  { key: "depot-job-send", units: ["depot"], section: ["Job work"], view: "jobout", sub: "", title: "Send your block to a job worker", time: "0:30" },
  { key: "depot-job-back", units: ["depot"], section: ["Job work"], view: "jobout", sub: "", title: "Slabs back from the job worker", time: "0:29" },
  { key: "trolley-planner", units: ["unit", "depot"], section: ["Trolley planner"], view: "trolley", sub: "", title: "Which block goes where on the trolley", time: "0:32" },
  { key: "stores", units: ["mine", "unit"], section: ["Stores"], view: "stores", sub: "", title: "Goods in, goods out to the machines", time: "0:38" },
  { key: "labour", units: ["mine", "unit"], section: ["Labour"], view: "labour", sub: "", title: "Daily attendance and monthly wages", time: "0:28" },
  { key: "unit-purchases", units: ["unit"], section: ["Purchases"], view: "purchases", sub: "", title: "Enter a block purchase", time: "0:37" },
  { key: "unit-import", units: ["unit", "depot"], section: ["Purchases", "Import"], view: "purchases", sub: "import", title: "An import bill and its landed cost", time: "0:33" },
  { key: "depot-purchases", units: ["depot"], section: ["Purchases"], view: "purchases", sub: "", title: "Enter slabs you bought", time: "0:28" },
  { key: "mine-sales", units: ["mine"], section: ["Sales"], view: "sales", sub: "", title: "Sell a block", time: "0:30" },
  { key: "sales-invoice", units: ["unit", "depot"], section: ["Sales"], view: "sales", sub: "", title: "Make a GST invoice", time: "0:35" },
  { key: "sales-send", units: ["mine", "unit", "depot"], section: ["Sales"], view: "sales", sub: "", title: "Send the invoice, e-way bill, payment", time: "0:27" },
  { key: "ledgers", units: ["mine", "unit", "depot"], section: ["Ledgers"], view: "ledgers", sub: "customer", title: "Who owes you, and whom you owe", time: "0:30" },
  { key: "masters", units: ["mine", "unit", "depot"], section: ["Masters"], view: "parties", sub: "customer", title: "Customers, suppliers and qualities", time: "0:34" },
  { key: "tally", units: ["mine", "unit", "depot"], section: ["Tally"], view: "tally", sub: "", title: "Take your invoices to Tally", time: "0:29" },
  { key: "team", units: ["mine", "unit", "depot"], section: ["Team"], view: "team", sub: "", title: "A login for each of your staff", time: "0:28" },
  { key: "settings", units: ["mine", "unit", "depot"], section: ["Settings"], view: "settings", sub: "company", title: "Firms, rates, menu and backup", time: "0:30" },
];

export const clipsFor = (u: HowUnit) => HOW_VIDEOS.filter((v) => v.units.includes(u));
