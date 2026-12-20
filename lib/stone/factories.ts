// The factory a block is lying at: optional, picked from Masters → Factories. The block keeps the factory's id and its
// name, so the name still shows to people who cannot open Masters. Blocks saved before factories had a master of their
// own carry only a name; that name is matched to the master when there is one.
import type { Block, Party, StoneDB } from "./types";
import { inStock } from "./godowns";

type Db = Pick<StoneDB, "blocks" | "parties">;
type At = Pick<Block, "factory" | "factoryId">;

const tidy = (s?: string) => (s ?? "").replace(/\s+/g, " ").trim();
const low = (s?: string) => tidy(s).toLowerCase();

export const factories = (db: Pick<StoneDB, "parties">) => db.parties.filter((p) => p.kind === "factory");
/** The master of the factory with this name, whatever its capitals and spaces. */
export const factoryNamed = (db: Pick<StoneDB, "parties">, name?: string) => (low(name) ? factories(db).find((p) => low(p.company) === low(name)) : undefined);

/** The master record of the factory a block is at. */
export function factoryOf(db: Pick<StoneDB, "parties">, b: At): Party | undefined {
  return (b.factoryId ? factories(db).find((p) => p.id === b.factoryId) : undefined) ?? factoryNamed(db, b.factory);
}
export const factoryName = (db: Pick<StoneDB, "parties">, b: At) => factoryOf(db, b)?.company || tidy(b.factory);

/** Puts a block at a factory, or takes it out when there is none. */
export function placeAt<T extends At>(b: T, at?: At): T {
  if (at?.factoryId || tidy(at?.factory)) { b.factory = tidy(at!.factory); if (at!.factoryId) b.factoryId = at!.factoryId; else delete b.factoryId; }
  else { delete b.factory; delete b.factoryId; }
  return b;
}

/** One value per factory, to compare and group blocks by; "" for a block without one. */
export const factoryKey = (db: Pick<StoneDB, "parties">, b: At) => { const p = factoryOf(db, b); return p ? p.id : low(b.factory); };

/** Blocks available at a factory: in stock, not on the saw or sold. */
export const blocksAt = (db: Db, p: Party) => db.blocks.filter((b) => inStock(b) && factoryOf(db, b)?.id === p.id);

export type FactoryRow = { key: string; name: string; blocks: number; tonnes: number; qualities: number };

/** Blocks available at each factory, most blocks first; blocks without a factory last. */
export function factoryStock(db: Pick<StoneDB, "parties">, blocks: Block[]): FactoryRow[] {
  const m = new Map<string, { name: string; list: Block[] }>();
  for (const b of blocks) {
    if (!inStock(b)) continue;
    const k = factoryKey(db, b);
    if (!m.has(k)) m.set(k, { name: factoryName(db, b), list: [] });
    m.get(k)!.list.push(b);
  }
  return [...m.entries()]
    .map(([key, { name, list }]) => ({ key, name, blocks: list.length, tonnes: list.reduce((a, b) => a + (b.tonnes || b.billedTonnes), 0), qualities: new Set(list.map((b) => b.variety)).size }))
    .sort((a, b) => Number(!a.key) - Number(!b.key) || b.blocks - a.blocks || a.name.localeCompare(b.name));
}

/** Factory names on blocks that are not in Masters yet, with how many blocks carry each. */
export function unlisted(db: Db): { name: string; blocks: number }[] {
  const m = new Map<string, { name: string; blocks: number }>();
  for (const b of db.blocks) {
    if (!low(b.factory) || factoryOf(db, b)) continue;
    const x = m.get(low(b.factory)) ?? { name: tidy(b.factory), blocks: 0 };
    x.blocks++;
    m.set(low(b.factory), x);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** After a factory is added or renamed: its blocks carry its id and its name as it is now. `was` is the name blocks had before. */
export function linkBlocks(db: Db, p: Party, was?: string) {
  for (const b of db.blocks) {
    const mine = b.factoryId ? b.factoryId === p.id : !!low(b.factory) && (low(b.factory) === low(p.company) || low(b.factory) === low(was));
    if (mine && (b.factoryId !== p.id || b.factory !== p.company)) { b.factoryId = p.id; b.factory = p.company; }
  }
}

/** A factory still holding blocks is not deleted. */
export const factoryInUse = (db: Db, p: Party) => db.blocks.some((b) => b.status !== "sold" && b.status !== "processed" && b.status !== "written_off" && factoryOf(db, b)?.id === p.id);
