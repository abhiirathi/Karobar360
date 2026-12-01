// A block found defective in stock: it is written off and its cost is shared equally by the blocks still in stock,
// so their cost (and the slabs cut from them) carries the loss. Kept as a damage entry, so it can be undone.
import { blockCost, r2, spreadDamage, today, uid } from "./calc";
import { firmOf } from "./firms";
import type { Block, DamageEvent, StoneDB, StoneSettings } from "./types";

/** Blocks that can be marked defective: in a godown, or at the quarry, and not out with a job worker. */
export const canBeDefective = (b: Block) => (b.status === "godown" || b.status === "at_mine") && !b.jw;

/** The blocks that take the cost: the other blocks in stock in the same place (godowns, or the quarry) of the same firm. */
export function sharers(db: StoneDB, b: Block, s: StoneSettings) {
  const firm = firmOf(b, s);
  return db.blocks.filter((x) => x.id !== b.id && x.status === b.status && !x.jw && firmOf(x, s) === firm);
}

export const isDefectEntry = (e: DamageEvent) => e.basis === "equal";

/** The damage entry that wrote this block off as defective, if any. */
export const defectEntry = (db: StoneDB, blockId: string) => db.damages.find((e) => isDefectEntry(e) && e.lines.some((l) => l.blockId === blockId));

/** Marks the block defective and spreads its cost equally over `ids`. */
export function markDefective(d: StoneDB, blockId: string, ids: string[], reason: string, date = today()) {
  const b = d.blocks.find((x) => x.id === blockId);
  if (!b || !ids.length) return;
  const e: DamageEvent = {
    id: uid(), date, vehicleNo: "", cause: reason.trim() || "Defective block",
    lines: [{ blockId, loss: r2(blockCost(b)), writeOff: true }],
    extra: 0, recovery: 0, basis: "equal", spreadIds: ids, alloc: {}, firmId: b.firmId, statusBefore: b.status,
  };
  e.alloc = spreadDamage(d.blocks, e);
  for (const [id, v] of Object.entries(e.alloc)) { const x = d.blocks.find((y) => y.id === id); if (x) x.damageAlloc = r2(x.damageAlloc + v); }
  b.status = "written_off";
  b.defects = [b.defects, e.cause].filter(Boolean).join(" · ");
  (d.damages ??= []).push(e);
}

/** Takes back a damage or defective entry: the shares come off the other blocks and the block is back in stock. */
export function undoDamage(d: StoneDB, e: DamageEvent) {
  for (const [id, v] of Object.entries(e.alloc)) { const b = d.blocks.find((x) => x.id === id); if (b) b.damageAlloc = r2(Math.max(0, b.damageAlloc - v)); }
  for (const l of e.lines) {
    const b = d.blocks.find((x) => x.id === l.blockId);
    if (b && l.writeOff && b.status === "written_off") b.status = e.statusBefore ?? "godown";
  }
  d.damages = d.damages.filter((x) => x.id !== e.id);
}
