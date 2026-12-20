// Blocks added straight into distribution stock, without a supplier bill: opening stock, or a block kept for sale as it is.
// Prices are optional. The weight is worked out from the size unless someone weighed the block.

import { cbm, today, uid } from "./calc";
import { cleanAliases } from "./aliases";
import { placeAt } from "./factories";
import { emptyBlock } from "./seed";
import type { Block, Grade, RateBasis, StoneType } from "./types";

export type DirectBlock = {
  no: string; date: string; firmId: string;
  variety: string; aliases?: string[]; stoneType: StoneType; grade: Grade;
  l: number; w: number; h: number; // cm
  tonnes: number; // weighed, 0 = worked out from the size
  rate: number; rateBasis: RateBasis; // cost price, 0 = not known yet
  mine: string; godown: string; factory?: string; factoryId?: string; note: string;
};

export const blankDirectBlock = (no: string, firmId = "", godown = ""): DirectBlock => ({
  no, date: today(), firmId, variety: "", aliases: undefined, stoneType: "marble", grade: "A", l: 0, w: 0, h: 0, tonnes: 0, rate: 0, rateBasis: "tonne", mine: "", godown, note: "",
});

/** Added without a bill, and no supplier picked since: nothing is owed for it, and its bill, papers and price are not asked for. */
export const isDirectBlock = (b: Pick<Block, "direct" | "source" | "supplierId">) => !!b.direct && b.source === "purchase" && !b.supplierId;

/** Weight from the size, in tonnes. */
export const sizeTonnes = (b: { l: number; w: number; h: number }, density: number) => Math.round(cbm(b as Block) * (density || 2.7) * 100) / 100;

/** What still has to be filled in, or "". Price, weight and place are never asked for. */
export function directBlockMissing(f: DirectBlock, taken: string[]): string {
  const no = f.no.trim().toUpperCase();
  if (!no) return "Enter the block no.";
  if (taken.some((x) => x.trim().toUpperCase() === no)) return "This block no. is already used";
  if (!f.variety.trim()) return "Enter the quality";
  if (!(f.l > 0 && f.w > 0 && f.h > 0)) return "Enter length, width and height";
  return "";
}

/** The block, in the depot from its date. A weight worked out from the size is kept as an estimate, not as weighed. */
export function makeDirectBlock(f: DirectBlock, density: number, photos: string[] = []): Block {
  const date = f.date || today();
  return {
    ...emptyBlock(), id: uid(), no: f.no.trim().toUpperCase(), variety: f.variety.trim(), aliases: cleanAliases(f.aliases, f.variety), stoneType: f.stoneType, grade: f.grade,
    source: "purchase", direct: true, mine: f.mine.trim(), date, receivedOn: date, l: f.l, w: f.w, h: f.h, tonnes: f.tonnes, billedTonnes: f.tonnes ? 0 : sizeTonnes(f, density),
    rate: f.rate, rateBasis: f.rateBasis, status: "godown", godown: f.godown.trim(), notes: f.note.trim(), photos, ...placeAt({}, f), ...(f.firmId ? { firmId: f.firmId } : {}),
  };
}
