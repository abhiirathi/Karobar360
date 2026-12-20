// The stone flow, in one place. Stone only ever moves forward:
//   1. Block at the mine  →  2. Block at the manufacturing unit (ours, or a job worker's)  →  3. Cut into slabs  →  4. Slabs in distribution, sold from there.
// A mine block can also be sold as it is. Once a block is cut, its slabs never go back to a unit or a mine,
// and once slabs reach distribution they stay there until sold.
import { firmOf, firmStage, firmsOf, moveIsForward } from "./firms";
export { firmStage, moveIsForward };
export type { FirmStage } from "./firms";
import type { Block, Firm, SlabLot, StoneDB, StoneSettings } from "./types";

export const mineFirms = (s: StoneSettings) => firmsOf(s).filter((f) => firmStage(f) === 0);
export const unitFirms = (s: StoneSettings) => firmsOf(s).filter((f) => firmStage(f) === 1 && f.modules.processing);
export const distFirms = (s: StoneSettings) => firmsOf(s).filter((f) => firmStage(f) === 2 && (f.modules.depot || f.modules.trading));

/** Where a block is in the flow. */
export type BlockStage = "mine" | "unit" | "jobwork" | "cut" | "sold" | "gone";
export function blockStage(b: Block): BlockStage {
  if (b.status === "at_mine") return "mine";
  if (b.status === "processing" && b.jw && !b.jw.closedOn) return "jobwork";
  if (b.status === "godown" || b.status === "processing") return "unit";
  if (b.status === "processed") return "cut";
  if (b.status === "sold") return "sold";
  return "gone";
}

/** Slabs are either still at the unit that cut them, or in distribution. */
export function lotInDistribution(l: SlabLot, s: StoneSettings) {
  if (l.site === "depot") return true;
  const f = firmsOf(s).find((x) => x.id === firmOf(l, s));
  return firmsOf(s).length > 1 && !!f && firmStage(f) === 2;
}

/** A block kept in a distribution firm's yard: for sale as it is, or waiting for a job worker. Not the unit's to cut. */
export function blockInDistribution(b: Block, s: StoneSettings) {
  if (b.status !== "godown" || firmsOf(s).length < 2) return false;
  const f = firmsOf(s).find((x) => x.id === firmOf(b, s));
  return !!f && firmStage(f) === 2;
}

/** The business has a distribution step: a distribution firm, or a depot in a single-firm setup. */
export function hasDistribution(db: StoneDB) {
  const s = db.settings;
  if (firmsOf(s).length > 1) return distFirms(s).length > 0;
  return !!(s.modules?.depot || s.modules?.trading);
}

/** The company runs every step itself: mine, manufacturing unit and distribution. */
export function hasAllSegments(db: StoneDB) {
  const s = db.settings;
  if (firmsOf(s).length > 1) return mineFirms(s).length > 0 && unitFirms(s).length > 0 && distFirms(s).length > 0;
  return !!(s.modules?.quarry && s.modules.processing) && hasDistribution(db);
}

/** Slabs are sold from distribution. While a business has that step, slabs still at the unit are not for sale yet. */
export const lotSellable = (l: SlabLot, root: StoneDB) => !hasDistribution(root) || lotInDistribution(l, root.settings);

/** Firms a lot may be sent to: only forward, from the unit to distribution. Lots already in distribution go nowhere. */
export function lotTargets(l: SlabLot, s: StoneSettings): Firm[] {
  if (lotInDistribution(l, s)) return [];
  const from = firmOf(l, s);
  return distFirms(s).filter((f) => f.id !== from);
}

/** Firms a mine block may be sent to for cutting: our manufacturing units. */
export function unitTargets(b: Block, s: StoneSettings): Firm[] {
  if (b.status !== "at_mine") return [];
  const from = firmOf(b, s);
  return unitFirms(s).filter((f) => f.id !== from);
}

/** Where slabs cut by an outside job worker come back to: a distribution firm, or the block's own firm when it sells slabs itself. */
export function jobworkReturnTargets(b: Block, root: StoneDB): { id: string; name: string }[] {
  const s = root.settings;
  if (firmsOf(s).length > 1) return distFirms(s).map((f) => ({ id: f.id, name: f.name }));
  return s.modules?.depot || s.modules?.trading ? [{ id: firmOf(b, s), name: s.company || "Your depot" }] : [];
}

/** The firm a new quarry block belongs to when it is entered from the group view: the mine. */
export const defaultMineFirm = (s: StoneSettings) => mineFirms(s)[0]?.id ?? firmsOf(s).find((f) => f.modules.quarry)?.id ?? "";

/** The firm a block was extracted or bought in: the start of its trail, else where it is now. */
export const originFirm = (b: Block, s: StoneSettings) => b.trail?.[0]?.from || firmOf(b, s);

/** For quarry figures: blocks this firm extracted, wherever they are now, with its own extraction costs. */
export function quarryDb(root: StoneDB, scoped: StoneDB, firmId: string | null): StoneDB {
  if (!firmId) return scoped;
  return { ...scoped, blocks: root.blocks.filter((b) => b.source === "own_mine" && originFirm(b, root.settings) === firmId) };
}

/** Counts for the four steps, across the group. */
export function flowCounts(root: StoneDB) {
  const s = root.settings;
  const t = (b: Block) => b.tonnes || b.billedTonnes || 0;
  const mine = root.blocks.filter((b) => b.status === "at_mine");
  const unit = root.blocks.filter((b) => blockStage(b) === "unit" && !blockInDistribution(b, s));
  const jw = root.blocks.filter((b) => blockStage(b) === "jobwork");
  const live = root.lots.filter((l) => l.available > 0);
  const atUnit = live.filter((l) => !lotInDistribution(l, s));
  const dist = live.filter((l) => lotInDistribution(l, s));
  return {
    mine: { n: mine.length, t: mine.reduce((a, b) => a + t(b), 0) },
    unit: { n: unit.length, t: unit.reduce((a, b) => a + t(b), 0), jw: jw.length },
    cut: { lots: atUnit.length, sqft: atUnit.reduce((a, l) => a + l.available, 0) },
    dist: { lots: dist.length, sqft: dist.reduce((a, l) => a + l.available, 0), blocks: root.blocks.filter((b) => blockInDistribution(b, s)).length },
  };
}
