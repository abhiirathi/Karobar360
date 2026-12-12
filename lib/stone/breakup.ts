// Cost economics, line by line: what a block cost (purchase side + processing) and each lot's share of it.
import { blockCost, purchaseValue } from "./calc";
import { cuttingCharge } from "./jobout";
import { storesShare } from "./costing";
import type { Block, SlabLot, StoneDB } from "./types";

export type CostLine = { label: string; amount: number; group: "block" | "process" | "after" };

/** The block's own cost (to our yard), line by line. Adds up to blockCost(b). */
export function blockLines(b: Block): CostLine[] {
  const L: CostLine[] = [];
  const add = (label: string, amount: number) => { if (Math.abs(amount) >= 0.5) L.push({ label, amount, group: "block" }); };
  if (b.source === "import") add("Import: share of CIF and charges", b.importCost + purchaseValue(b));
  else {
    add(b.source === "own_mine" ? "Extraction" : "Stone value", purchaseValue(b));
    add("Royalty + DMFT", b.royalty + b.dmft);
    if (b.importCost) add("Import charges", b.importCost);
  }
  add("Freight to yard", b.freight);
  add("Loading / crane", b.loading);
  add("Other charges", b.otherCost);
  add("Share of damaged / defective blocks", b.damageAlloc);
  const rest = blockCost(b) - L.reduce((a, x) => a + x.amount, 0);
  if (Math.abs(rest) >= 1) L.push({ label: "Other block cost", amount: rest, group: "block" });
  return L;
}

/** Processing on the block: the job worker's cutting, freight and extras, and/or sawing on our own machines. */
export function processLines(root: StoneDB, b: Block): CostLine[] {
  const L: CostLine[] = [];
  const add = (label: string, amount: number) => { if (Math.abs(amount) >= 0.5) L.push({ label, amount, group: "process" }); };
  if (b.jw) {
    const w = root.parties.find((p) => p.id === b.jw!.workerId)?.company;
    add(`Cutting${w ? ` (${w})` : " (job worker)"}`, cuttingCharge(b));
    add("Freight to job worker", b.jw.freightOut);
    for (const c of b.jw.costs) add(c.label || "Other job cost", c.amount || 0);
  }
  const jobs = root.jobs.filter((j) => j.blockId === b.id);
  const sum = (k: "power" | "blades" | "resin" | "netting" | "polishing" | "labour" | "other") => jobs.reduce((a, j) => a + (j[k] || 0), 0);
  add("Sawing: power", sum("power"));
  add("Sawing: blades", sum("blades"));
  add("Resin", sum("resin"));
  add("Netting", sum("netting"));
  add("Polishing", sum("polishing"));
  add("Labour", sum("labour"));
  add("Other processing", sum("other"));
  return L;
}

/** Block cost plus everything spent processing it so far. */
export const blockFullCost = (root: StoneDB, b: Block) => blockCost(b) + processLines(root, b).reduce((a, x) => a + x.amount, 0);

/**
 * One lot's cost, line by line, adding up to its total cost (lotCost).
 * Lots cut from a block take the block's and its processing's lines by their share of the block's sq ft;
 * whatever else the lot carries (freight to the depot, extras on a slab entry, a part sent on) shows as one line.
 */
export function lotLines(root: StoneDB, l: SlabLot): { lines: CostLine[]; total: number; share: number; block?: Block } {
  const block = l.blockId ? root.blocks.find((b) => b.id === l.blockId) : undefined;
  const lines: CostLine[] = [];
  let share = 0;
  if (block) {
    const sib = root.lots.filter((x) => x.blockId === block.id).reduce((a, x) => a + x.sqft, 0);
    share = sib > 0 ? l.sqft / sib : 0;
    for (const x of [...blockLines(block), ...processLines(root, block)]) lines.push({ ...x, amount: x.amount * share });
    const rest = l.cost - lines.reduce((a, x) => a + x.amount, 0);
    if (Math.abs(rest) >= 1) lines.push({ label: rest > 0 ? "Freight to depot and other extras" : "Cost moved with slabs sent on", amount: rest, group: "after" });
  } else if (l.cost) {
    const freight = (l.trail ?? []).reduce((a, t) => a + (t.freight || 0), 0);
    const bought = l.cost - freight;
    lines.push({ label: l.shipmentId ? "Landed import cost" : "Purchase cost", amount: bought, group: "block" });
    if (freight) lines.push({ label: "Freight on transfers", amount: freight, group: "after" });
  }
  const stores = storesShare(root, l);
  if (stores) lines.push({ label: "Share of stores issued that month", amount: stores, group: "after" });
  return { lines, total: lines.reduce((a, x) => a + x.amount, 0), share, block };
}
