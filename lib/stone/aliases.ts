// Alias names of a block or a slab lot. The same stone is sold under different names: Carrara White worldwide may go by
// another name in Kishangarh. The quality (actual name) stays the one on invoices; aliases only help people find the stock.

import type { Block, SlabLot, StoneDB } from "./types";

const low = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Trimmed, each name once (capitals ignored), without the actual name itself. Empty → undefined, so nothing is saved. */
export function cleanAliases(list: string[] | undefined, actual = ""): string[] | undefined {
  const seen = new Set([low(actual)]);
  const out: string[] = [];
  for (const x of list ?? []) {
    const k = low(x);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(x.trim().replace(/\s+/g, " "));
  }
  return out.length ? out : undefined;
}

/** A lot goes by its own alias names and by those of the block it was cut from. Pass the whole group's data. */
export function lotAliases(root: Pick<StoneDB, "blocks">, l: Pick<SlabLot, "aliases" | "blockId" | "variety">): string[] {
  const b = l.blockId ? root.blocks.find((x) => x.id === l.blockId) : undefined;
  return cleanAliases([...(l.aliases ?? []), ...(b?.aliases ?? [])], l.variety) ?? [];
}

const index = new WeakMap<object, Map<string, string[]>>();

/**
 * Every alias already used for this quality, on any block, lot or customer's block: offered again on the next one.
 * Worked out once per version of the data (each save makes a new object).
 */
export function knownAliases(root: StoneDB, quality: string): string[] {
  let m = index.get(root);
  if (!m) {
    m = new Map();
    for (const x of [...root.blocks, ...root.lots, ...(root.jobwork ?? []).flatMap((o) => o.blocks)]) if (x.aliases?.length) m.set(low(x.variety), [...(m.get(low(x.variety)) ?? []), ...x.aliases]);
    for (const [k, v] of m) m.set(k, cleanAliases(v, k) ?? []);
    index.set(root, m);
  }
  return m.get(low(quality)) ?? [];
}

/** Text for search boxes: the actual name and every alias. */
export const blockNames = (b: Pick<Block, "variety" | "aliases">) => [b.variety, ...(b.aliases ?? [])].join(" ");
export const lotNames = (root: Pick<StoneDB, "blocks">, l: SlabLot) => [l.variety, ...lotAliases(root, l)].join(" ");
