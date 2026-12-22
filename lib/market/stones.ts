// Names of stones → their colour, and the drawn texture that stands for them. Used to sort listings by colour, to draw
// the stone in a room, and in place of a missing photo (always marked as an illustration).
import type { StoneType } from "@/lib/stone/types";
import type { Colour } from "./types";

export type Tex = "statuario" | "calacatta" | "carrara" | "makrana" | "marquina" | "galaxy" | "udaipur" | "jalore" | "tanbrown" | "onyx" | "travertine" | "crema" | "jaisalmer" | "kota" | "rainforest" | "fantasy";

export const COLOURS: { key: Colour; label: string; tex: Tex }[] = [
  { key: "white", label: "White", tex: "statuario" },
  { key: "beige", label: "Beige", tex: "travertine" },
  { key: "yellow", label: "Yellow", tex: "onyx" },
  { key: "pink", label: "Pink", tex: "jalore" },
  { key: "brown", label: "Brown", tex: "tanbrown" },
  { key: "green", label: "Green", tex: "udaipur" },
  { key: "blue", label: "Blue", tex: "kota" },
  { key: "grey", label: "Grey", tex: "carrara" },
  { key: "black", label: "Black", tex: "marquina" },
  { key: "multi", label: "Mixed", tex: "fantasy" },
];
export const colourLabel = (c: string) => COLOURS.find((x) => x.key === c)?.label ?? "Mixed";
export const isColour = (c: unknown): c is Colour => COLOURS.some((x) => x.key === c);

/** First match wins: the more exact names come first. */
const NAMES: [RegExp, Colour, Tex][] = [
  [/rain ?forest|bidasar/i, "brown", "rainforest"],
  [/onyx/i, "yellow", "onyx"],
  [/taj ?mahal|perla|quartzite/i, "beige", "crema"],
  [/fantasy|katni|toronto|cobra|dyna ?brown/i, "multi", "fantasy"],
  [/calacatta|calcutta|gold ?vein/i, "white", "calacatta"],
  [/statuario|satvario|sat?uario|mich[ea]?e?l ?angelo/i, "white", "statuario"],
  [/carr?ara|banswara/i, "white", "carrara"],
  [/marquina|nero|portoro|black ?marble/i, "black", "marquina"],
  [/galaxy|absolute|jet|black|kala/i, "black", "galaxy"],
  [/travertine|treventine|silver ?trav/i, "beige", "travertine"],
  [/crema|botti?ch?ino|beige|dyna|burdur|perlato|cream|marfil|ivory|desert|sahara/i, "beige", "crema"],
  [/udaipur|kesariya ?green|forest ?green|verde|green|hassan|jade/i, "green", "udaipur"],
  [/jaisalmer|yellow|golden|gold|mustard|teak/i, "yellow", "jaisalmer"],
  [/pink|jalore|rosy|rosa|chima|gulabi/i, "pink", "jalore"],
  [/kota|blue|vizag|sodalite|lavender|azul/i, "blue", "kota"],
  [/tan ?brown|baltic|coffee|brown|chocolate|emperador|red|rosso|ruby|imperial/i, "brown", "tanbrown"],
  [/gr[ae]y|steel|silver|armani|pietra|ash|smoke/i, "grey", "carrara"],
  [/makrana|albeta|dungri|morwad|agari?ya|nizar?ana|wonder|ambaji|vietnam|thassos|sivec|volakas|arna|lasa|white|safed|spider/i, "white", "makrana"],
];

export function stoneLook(name: string, type: StoneType | string): { colour: Colour; tex: Tex } {
  for (const [re, colour, tex] of NAMES) if (re.test(name)) return { colour, tex };
  if (type === "onyx") return { colour: "yellow", tex: "onyx" };
  if (type === "sandstone") return { colour: "beige", tex: "jaisalmer" };
  if (type === "granite") return { colour: "multi", tex: "tanbrown" };
  return { colour: "multi", tex: "fantasy" };
}
/** The stone's name is one we know: used to keep free text typed in the shared demo account off the public site. */
export const knownStone = (name: string) => NAMES.some(([re]) => re.test(name));

export const MATERIALS: { key: string; label: string }[] = [
  { key: "marble", label: "Marble" }, { key: "granite", label: "Granite" }, { key: "quartzite", label: "Quartzite" },
  { key: "sandstone", label: "Sandstone" }, { key: "onyx", label: "Onyx" }, { key: "travertine", label: "Travertine" }, { key: "limestone", label: "Limestone" }, { key: "other", label: "Other stone" },
];
export const materialLabel = (m: string) => MATERIALS.find((x) => x.key === m)?.label ?? "Stone";
export function materialOf(name: string, type: StoneType | string): string {
  if (/travertine|treventine/i.test(name)) return "travertine";
  if (/\bkota\b|jaisalmer|limestone/i.test(name) && type !== "granite") return "limestone";
  return MATERIALS.some((m) => m.key === type) ? String(type) : "other";
}

export const texUrl = (t: string, small = false) => `/market/stones/${t}${small ? "-s" : ""}.webp`;

/** Address of a photo at about this width. Photos kept in the app's own files have one size. */
export const at = (src: string, w: number) => (src.startsWith("/api/market/img/") ? `${src}?w=${w}` : src);

/** Where people use it, and what each stone is commonly chosen for. */
export const USES: { key: string; label: string; ok: string[] }[] = [
  { key: "floor", label: "Floor", ok: ["marble", "granite", "limestone", "sandstone", "quartzite", "travertine"] },
  { key: "kitchen", label: "Kitchen counter", ok: ["granite", "quartzite"] },
  { key: "wall", label: "Feature wall", ok: ["marble", "onyx", "travertine", "quartzite"] },
  { key: "bath", label: "Bathroom", ok: ["marble", "granite", "travertine", "limestone", "quartzite"] },
  { key: "stairs", label: "Stairs", ok: ["granite", "marble", "limestone"] },
  { key: "outdoor", label: "Outdoor", ok: ["granite", "sandstone", "limestone"] },
];

export const CARE: Record<string, string> = {
  marble: "Marble is soft enough to scratch, and lemon, vinegar and some cleaners leave dull marks. Ask for it sealed and wipe spills soon.",
  granite: "Granite is hard and takes heat and daily use well. Most polished granite needs only an occasional sealing.",
  quartzite: "Quartzite is harder than marble with a similar look. Seal it, and use a board for cutting.",
  sandstone: "Sandstone is porous and grippy, which suits outdoor floors. Seal it to keep out water stains.",
  onyx: "Onyx lets light through and is soft. It suits lit walls and panels better than floors or kitchen counters.",
  travertine: "Travertine has natural holes, sold open or filled. It marks with acids like marble does, so seal it.",
  limestone: "Limestone is dense but marks with acids. Leather or honed finishes hide wear better than a high polish.",
  other: "Ask the company how this stone is sealed and cleaned before you decide where to use it.",
};
