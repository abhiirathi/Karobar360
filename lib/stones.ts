// The five Rajasthan stones the public website can be themed in.
// Each one has a texture, drawn as an SVG noise filter (no photos to download), and its own colours in app/globals.css ([data-stone]).

export type StoneKey = "makrana" | "udaipur" | "jalore" | "jaisalmer" | "kota";

export const STONES: { key: StoneKey; name: string; kind: string }[] = [
  { key: "makrana", name: "Makrana", kind: "White marble" },
  { key: "udaipur", name: "Udaipur Green", kind: "Green marble" },
  { key: "jalore", name: "Jalore", kind: "Rosy pink granite" },
  { key: "jaisalmer", name: "Jaisalmer", kind: "Yellow sandstone" },
  { key: "kota", name: "Kota", kind: "Blue limestone" },
];

export const DEFAULT_STONE: StoneKey = "udaipur";
export const STONE_STORE = "sankhya.stone";
export const isStone = (s: unknown): s is StoneKey => STONES.some((x) => x.key === s);

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
const f = (n: number) => n.toFixed(3);

/** Thin veins on a plain ground: turbulence is near zero along creases, so those creases become the veins. */
function marble(base: string, vein: string, freq: string, seed: number, cloud: string) {
  const b = hex(base), v = hex(vein), c = hex(cloud);
  const row = (i: number) => `${f(b[i] - v[i])} 0 0 0 ${f(v[i])}`;
  return `
<filter id="v" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="turbulence" baseFrequency="${freq}" numOctaves="5" seed="${seed}"/>
  <feComponentTransfer><feFuncR type="table" tableValues="0 0.62 0.93 1 1 1 1 1 1 1"/></feComponentTransfer>
  <feColorMatrix type="matrix" values="${row(0)} ${row(1)} ${row(2)} 0 0 0 0 1"/>
</filter>
<filter id="c" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.0022" numOctaves="3" seed="${seed + 3}"/>
  <feColorMatrix type="matrix" values="0 0 0 0 ${f(c[0])} 0 0 0 0 ${f(c[1])} 0 0 0 0 ${f(c[2])} 0.9 0 0 0 -0.32"/>
</filter>
<g transform="rotate(-28 600 300)"><rect x="-700" y="-900" width="2600" height="2400" filter="url(#v)"/></g>
<rect width="1200" height="600" filter="url(#c)"/>`;
}

/** Speckled granite: three thresholded noise channels become grey, white and black grains on the base colour. */
function granite(base: string, grey: RGB, white: RGB, black: RGB) {
  const b = hex(base);
  const row = (i: number) => `${f(grey[i])} ${f(white[i])} ${f(black[i])} 0 ${f(b[i])}`;
  return `
<filter id="g" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.24" numOctaves="3" seed="4"/>
  <feComponentTransfer>
    <feFuncR type="discrete" tableValues="0 1"/>
    <feFuncG type="discrete" tableValues="0 0 1"/>
    <feFuncB type="discrete" tableValues="0 0 0 1"/>
  </feComponentTransfer>
  <feColorMatrix type="matrix" values="${row(0)} ${row(1)} ${row(2)} 0 0 0 0 1"/>
</filter>
<rect width="1200" height="600" filter="url(#g)"/>`;
}

/** Soft layered stone (sandstone bedding, Kota mottling) with a fine grain on top. */
function layered(base: string, tint: RGB, freq: string, seed: number, grain: number) {
  const b = hex(base);
  const row = (i: number) => `${f(tint[i])} 0 0 0 ${f(b[i] - tint[i] / 2)}`;
  return `
<filter id="s" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="4" seed="${seed}"/>
  <feColorMatrix type="matrix" values="${row(0)} ${row(1)} ${row(2)} 0 0 0 0 1" result="l"/>
  <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="${seed + 1}" result="n"/>
  <feComposite in="l" in2="n" operator="arithmetic" k1="0" k2="1" k3="${grain}" k4="${-grain / 2}"/>
</filter>
<rect width="1200" height="600" filter="url(#s)"/>`;
}

const BODY: Record<StoneKey | "galaxy", () => string> = {
  makrana: () => marble("#f1f0eb", "#7f8487", "0.0032 0.012", 7, "#c9c6bd"),
  udaipur: () => marble("#22573f", "#cfe2d4", "0.0036 0.013", 11, "#0f2f22"),
  jalore: () => granite("#c38f86", [-0.18, -0.1, -0.06], [0.2, 0.26, 0.27], [-0.66, -0.56, -0.54]),
  jaisalmer: () => layered("#d2ad66", [0.36, 0.3, 0.16], "0.0035 0.026", 5, 0.12),
  kota: () => layered("#5f747c", [0.22, 0.24, 0.25], "0.006 0.01", 9, 0.08),
  // Black galaxy granite for the dark band: black with grey and gold flecks.
  galaxy: () => granite("#121313", [0.06, 0.06, 0.06], [0.1, 0.08, 0.04], [-0.06, -0.06, -0.06]),
};

const cache = new Map<string, string>();

/** The stone's texture as a CSS url(), 1200 × 600, drawn by the browser once and reused. */
export function stoneTexture(key: StoneKey | "galaxy") {
  let u = cache.get(key);
  if (!u) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMid slice">${BODY[key]()}</svg>`;
    u = `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, " "))}")`;
    cache.set(key, u);
  }
  return u;
}
