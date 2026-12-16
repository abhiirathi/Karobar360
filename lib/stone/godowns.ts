// Where our own blocks are and what has happened to them.
import type { Block, BlockStatus, StoneDB } from "./types";
import { blockCost } from "./calc";

export const STATUS_LABEL: Record<BlockStatus, string> = {
  at_mine: "At mine",
  godown: "In godown",
  processing: "Processing",
  processed: "Processed",
  sold: "Sold as block",
  written_off: "Written off",
};

/** Blocks we still hold as blocks: in a godown, or lying at our quarry. */
export const IN_STOCK: BlockStatus[] = ["godown", "at_mine"];
export const inStock = (b: Block) => IN_STOCK.includes(b.status);

/** Godown names from Masters, in the order they were added. */
export const godowns = (db: StoneDB) => db.parties.filter((p) => p.kind === "godown").map((p) => p.company).filter(Boolean);

/** The block has arrived: received date and weighbridge net weight entered (a block bought per CBM needs only the date). */
export const isReceived = (b: Block) => !!b.receivedOn && (b.tonnes > 0 || (b.source === "import" && b.rateBasis === "cbm"));
/** There is no "in transit" stage: a bought block is in its godown or yard straight away (blocks only shift between godowns). */
export const inTransit = (_b: Block) => false;
/** Ready for the saw: in a godown. The net weight, if typed later, replaces the billed weight. */
export const readyToProcess = (b: Block) => b.status === "godown";

/** Blocks at the unit: received into a godown or on the saw. Every screen counts them with this, so the figures agree. */
export function unitBlocks(db: StoneDB) {
  const blocks = db.blocks.filter((b) => readyToProcess(b) || b.status === "processing");
  const transit = db.blocks.filter(inTransit);
  return {
    blocks, transit,
    tonnes: blocks.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0),
    cost: blocks.reduce((a, b) => a + blockCost(b), 0),
    onSaw: blocks.filter((b) => b.status === "processing").length,
  };
}

/**
 * When a block first came into stock, kept for good: it still shows on its slabs after the block is cut.
 * Falls back to the date on the block when no received date was entered, and says which of the two it is.
 */
export function blockIn(b: Block | undefined): { date: string; how: "received" | "extracted" | "added" | "billed" } | null {
  if (b?.receivedOn) return { date: b.receivedOn, how: "received" };
  if (b?.date) return { date: b.date, how: b.source === "own_mine" ? "extracted" : b.direct ? "added" : "billed" };
  return null;
}

/** Where a block is, in a few words. */
export const whereIs = (b: Block) => (inTransit(b) ? "In transit" : b.status === "godown" ? b.godown || "Godown" : b.status === "processing" && b.jw && !b.jw.closedOn ? "At job worker" : STATUS_LABEL[b.status] ?? b.status);

// Statuses used before blocks moved to godown → processing → processed.
const OLD: Record<string, BlockStatus> = { in_yard: "godown", in_transit: "godown", on_saw: "processing", sawn: "processed", rejected: "written_off" };

/** Brings blocks saved with the old statuses onto the new ones. Returns true when anything changed. */
export function migrateBlocks(db: StoneDB) {
  const first = godowns(db)[0] ?? "";
  let changed = false;
  for (const b of db.blocks) {
    const s = b.status as string;
    if (!(s in OLD)) continue;
    // A quarry block on its way out of the mine stays the mine's until it is sold or sent on.
    b.status = s === "in_transit" && b.source === "own_mine" ? "at_mine" : OLD[s];
    if (b.status === "godown" && !b.godown) b.godown = first;
    changed = true;
  }
  return changed;
}
