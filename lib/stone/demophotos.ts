// Stone photos for the sample company, so Find by photo can be tried in the demo.
// Real photos from Wikimedia Commons, cropped and kept in public/demo-photos (credits in CREDITS.txt there).
import type { StoneDB } from "./types";

const p = (n: string) => `/demo-photos/${n}.jpg`;

/** Block number or lot number → its photo. */
export const DEMO_PHOTOS: Record<string, string> = Object.fromEntries([
  // the quarry company: blocks still at the mine
  "MW-230", "MW-231", "MW-232",
  // the processing unit: blocks in the yard, and lots cut there
  "MW-227", "MW-228", "MW-229", "MK-A-0918", "AG-3301", "UG-118", "UG-119", "TR-BB-42", "TR-BB-43", "L-115", "L-117", "L-119",
  // the depot: lots on sale
  "L-101", "L-102", "L-103", "L-116", "L-118", "L-120",
].map((no) => [no, p(no.toLowerCase())]));

/** Puts the photos on the sample blocks and lots that have none. Returns how many it changed. */
export function addDemoPhotos(db: Pick<StoneDB, "blocks" | "lots">): number {
  let n = 0;
  for (const b of db.blocks ?? []) { const src = DEMO_PHOTOS[b.no]; if (src && !b.photos?.length) { b.photos = [src]; n++; } }
  for (const l of db.lots ?? []) { const src = DEMO_PHOTOS[l.lotNo]; if (src && !l.photos?.length) { l.photos = [src]; n++; } }
  return n;
}
