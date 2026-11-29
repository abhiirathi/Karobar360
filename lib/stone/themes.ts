// Colour themes for the stone workspace. Each one is named after a stone the trade knows, has a light and a dark
// version, and only changes colours: layout, type and spacing stay one system. No violet anywhere.
// A person's own pick (kept on their device) wins over the company's default, which the owner sets in Customise.

export type ThemeKey = "forest" | "makrana" | "sandstone" | "granite" | "kota" | "onyx";

export const THEMES: { key: ThemeKey; label: string; hint: string; swatch: [string, string, string] }[] = [
  { key: "forest", label: "Forest", hint: "Deep green on grey-green, the Karobar360 look", swatch: ["#d3d8d0", "#ffffff", "#0d6b4e"] },
  { key: "makrana", label: "Makrana", hint: "Warm white marble with bronze", swatch: ["#e7e2d9", "#fffdf9", "#8a5a2b"] },
  { key: "sandstone", label: "Sandstone", hint: "Dholpur sand with terracotta", swatch: ["#e9dcc9", "#fffaf2", "#b4532a"] },
  { key: "granite", label: "Granite", hint: "Cool grey with slate blue", swatch: ["#d6dade", "#ffffff", "#2c5878"] },
  { key: "kota", label: "Kota", hint: "Blue-green Kota stone", swatch: ["#d2dcda", "#ffffff", "#1f6e72"] },
  { key: "onyx", label: "Onyx", hint: "Near-black with gold, best in dark mode", swatch: ["#1a1916", "#25231f", "#c9a24a"] },
];

export const THEME_KEY = "karobar360.palette";
export const isTheme = (k: unknown): k is ThemeKey => THEMES.some((t) => t.key === k);

/** Puts a theme on the page. "forest" is the default and needs no attribute. */
export function applyTheme(k: ThemeKey | null) {
  const d = document.documentElement;
  if (!k || k === "forest") d.removeAttribute("data-theme"); else d.setAttribute("data-theme", k);
}
export function myTheme(): ThemeKey | null {
  try { const v = localStorage.getItem(THEME_KEY); return isTheme(v) ? v : null; } catch { return null; }
}
export function setMyTheme(k: ThemeKey | null) {
  try { if (k) localStorage.setItem(THEME_KEY, k); else localStorage.removeItem(THEME_KEY); } catch {}
}
