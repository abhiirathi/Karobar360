// Photos and documents inside the records, at the places the web account stores them as separate files
// (app/api/stone/data: blocks and lots photos, slab photos, Cut planner photos, bill of lading).
// The pen drive keeps them inside the records as data URLs; the web keeps "file:<id>". Sync swaps one for the other.
import type { Section } from "./perm";

type Fn = (v: string) => Promise<string>;
type CutPhotos = { whole?: { src?: unknown }; faces?: Record<string, { src?: unknown } | undefined> };

async function cut(xs: { cutPhotos?: CutPhotos }[], f: Fn) {
  for (const x of xs) for (const p of [x?.cutPhotos?.whole, ...Object.values(x?.cutPhotos?.faces ?? {})]) if (p && typeof p.src === "string") p.src = await f(p.src);
}
const list = async (xs: unknown, f: Fn) => (Array.isArray(xs) ? Promise.all(xs.map((p) => (typeof p === "string" ? f(p) : p))) : xs);

/** Runs `f` on every photo or document string of a section, in place, and returns the section. */
export async function mapFiles<T>(section: Section, data: T, f: Fn): Promise<T> {
  if (!Array.isArray(data)) return data;
  if (section === "blocks" || section === "lots") for (const x of data as { photos?: unknown[] }[]) if (x && Array.isArray(x.photos)) x.photos = (await list(x.photos, f)) as unknown[];
  if (section === "blocks") await cut(data as { cutPhotos?: CutPhotos }[], f);
  if (section === "lots") for (const l of data as { slabs?: { photos?: unknown[] }[] }[]) for (const x of l?.slabs ?? []) if (Array.isArray(x.photos)) x.photos = (await list(x.photos, f)) as unknown[];
  if (section === "shipments") for (const x of data as { blFile?: { data?: unknown } | null }[]) if (x?.blFile && typeof x.blFile.data === "string") x.blFile.data = await f(x.blFile.data);
  if (section === "jobwork") await cut((data as { blocks?: { cutPhotos?: CutPhotos }[] }[]).flatMap((o) => o?.blocks ?? []), f);
  return data;
}

export const FILE_REF = /^file:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const DATA_URL = /^data:([\w/+.-]+);base64,(.+)$/s;
