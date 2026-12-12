// Marketing events for the Meta Pixel. Only standard events and counts, never business data (stock, parties,
// amounts) or personal details. Does nothing when the pixel is not loaded: not the live site, the pen drive
// edition, /admin, or a blocker.

type Fbq = ((cmd: "track" | "trackCustom" | "init", name: string, params?: Record<string, unknown>) => void) & { loaded?: boolean };
declare global { interface Window { fbq?: Fbq } }

/** Meta Pixel "SankhyaOS Website" (Events Manager, ad account 335516146995040). Not a secret: it is visible in every page. */
export const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || "1046209808510999";
/** Only the live site sends events, so test copies and Vercel previews don't add fake visits to the ads data. */
const LIVE_HOSTS = ["sankhyaos.co.in", "www.sankhyaos.co.in"];

/** Where the pixel may run: the website and the installed web app, not the pen drive edition or the admin panel. */
export function pixelAllowed(path: string): boolean {
  if (!PIXEL_ID || typeof window === "undefined") return false;
  if (window.k360Desktop || window.location.protocol === "k360:") return false;
  if (!LIVE_HOSTS.includes(window.location.hostname) && !process.env.NEXT_PUBLIC_META_PIXEL_ID) return false;
  return !path.startsWith("/admin") && !path.startsWith("/stone/offline");
}

/** Meta standard events used: PageView, ViewContent (demo opened), Contact (WhatsApp or call tapped), Lead (sign-up started), StartTrial. */
export function track(event: "ViewContent" | "Contact" | "Lead" | "StartTrial", params?: Record<string, unknown>) {
  try { window.fbq?.("track", event, params); } catch { /* never let tracking break the page */ }
}

/** The same event only once per browser tab session (e.g. Lead when the profile screen is shown again after a reload). */
export function trackOnce(key: string, event: Parameters<typeof track>[0], params?: Record<string, unknown>) {
  try {
    const k = `k360-px-${key}`;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
  } catch { /* storage blocked: track anyway */ }
  track(event, params);
}
