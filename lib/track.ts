// Marketing events for the Meta Pixel, also kept in Sankhya OS's own database for /admin → Website. Only standard events and counts, never business data (stock, parties,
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

type Ev = "PageView" | "ViewContent" | "Contact" | "Lead" | "StartTrial";

/** A random id for this browser and one for this visit. No name, email or phone is ever attached. */
function ids() {
  const rnd = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/-/g, "").slice(0, 24);
  let v = "", s = "";
  try { v = localStorage.getItem("k360-vid") || ""; if (!v) { v = rnd(); localStorage.setItem("k360-vid", v); } } catch { v = rnd(); }
  try { s = sessionStorage.getItem("k360-sid") || ""; if (!s) { s = rnd(); sessionStorage.setItem("k360-sid", s); } } catch { s = rnd(); }
  return { v, s };
}

/** Where this visit came from, worked out on its first page: UTM tags, an ad click id, the referring site, or direct. */
function source(): { src: string; med: string; camp: string } {
  try { const k = sessionStorage.getItem("k360-src"); if (k) return JSON.parse(k); } catch {}
  const q = new URLSearchParams(window.location.search);
  let r = { src: q.get("utm_source") || "", med: q.get("utm_medium") || "", camp: q.get("utm_campaign") || "" };
  // Which ad of the campaign: "kgn_jan / photo", so /admin → Website lists each ad on its own row.
  const ad = q.get("utm_content");
  if (r.camp && ad) r.camp = `${r.camp} / ${ad}`;
  if (!r.src && q.get("fbclid")) r = { ...r, src: "facebook", med: r.med || "social" };
  if (!r.src && q.get("gclid")) r = { ...r, src: "google", med: r.med || "cpc" };
  if (!r.src && document.referrer) {
    try {
      const h = new URL(document.referrer).hostname.replace(/^www\./, "").replace(/^(m|l|lm)\./, "");
      if (!h.endsWith("sankhyaos.co.in")) {
        const name = /google\./.test(h) ? "google" : /facebook\.com|fb\.com/.test(h) ? "facebook" : /instagram\.com/.test(h) ? "instagram" : /bing\./.test(h) ? "bing" : h;
        r = { ...r, src: name, med: name === "google" || name === "bing" ? "organic" : ["facebook", "instagram"].includes(name) ? "social" : "referral" };
      }
    } catch {}
  }
  try { sessionStorage.setItem("k360-src", JSON.stringify(r)); } catch {}
  return r;
}

/** Records the event in Sankhya OS's own database too, for /admin → Website (app/api/events). */
function log(event: Ev) {
  try {
    const { v, s } = ids();
    const body = JSON.stringify({ e: event, p: window.location.pathname, v, s, ...source() });
    if (!navigator.sendBeacon?.("/api/events", body)) fetch("/api/events", { method: "POST", body, keepalive: true }).catch(() => {});
  } catch { /* never let tracking break the page */ }
}

/** A page was opened: the Meta Pixel's PageView and our own record of it. */
export function pageView() {
  try { window.fbq?.("track", "PageView"); } catch {}
  log("PageView");
}

/** Meta standard events used: PageView, ViewContent (demo opened), Contact (WhatsApp or call tapped, or a marketplace enquiry sent), Lead (demo requested or sign-up started), StartTrial. */
export function track(event: Exclude<Ev, "PageView">, params?: Record<string, unknown>) {
  if (typeof window === "undefined" || !pixelAllowed(window.location.pathname)) return;
  try { window.fbq?.("track", event, params); } catch { /* never let tracking break the page */ }
  log(event);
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
