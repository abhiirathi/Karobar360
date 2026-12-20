// The factory a block is lying at: an optional name typed on the block, next to its godown.
import type { Block, StoneDB } from "./types";
import { inStock } from "./godowns";

const tidy = (s?: string) => (s ?? "").replace(/\s+/g, " ").trim();

/** Every factory name in use, A to Z. Spellings that differ only in capitals count as one. */
export function factoryNames(db: Pick<StoneDB, "blocks">): string[] {
  const m = new Map<string, string>();
  for (const b of db.blocks) { const n = tidy(b.factory); if (n && !m.has(n.toLowerCase())) m.set(n.toLowerCase(), n); }
  return [...m.values()].sort((a, b) => a.localeCompare(b));
}

/** The name to save: spaces tidied, and written the way that factory is already written. Empty gives undefined. */
export function cleanFactory(db: Pick<StoneDB, "blocks">, typed?: string): string | undefined {
  const n = tidy(typed);
  return n ? factoryNames(db).find((x) => x.toLowerCase() === n.toLowerCase()) ?? n : undefined;
}

export const atFactory = (b: Block, name: string) => tidy(b.factory).toLowerCase() === tidy(name).toLowerCase();

export type FactoryRow = { name: string; blocks: number; tonnes: number; qualities: number };

/** Blocks available (in stock, not on the saw or sold) at each factory, most blocks first. The row with no name is the blocks without one. */
export function factoryStock(blocks: Block[]): FactoryRow[] {
  const m = new Map<string, { name: string; list: Block[] }>();
  for (const b of blocks) {
    if (!inStock(b)) continue;
    const name = tidy(b.factory), k = name.toLowerCase();
    if (!m.has(k)) m.set(k, { name, list: [] });
    m.get(k)!.list.push(b);
  }
  return [...m.values()]
    .map(({ name, list }) => ({ name, blocks: list.length, tonnes: list.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0), qualities: new Set(list.map((b) => b.variety)).size }))
    .sort((a, b) => Number(!a.name) - Number(!b.name) || b.blocks - a.blocks || a.name.localeCompare(b.name));
}
