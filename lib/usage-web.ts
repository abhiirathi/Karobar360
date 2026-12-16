// Records how a company account is used on the website and the installed app, the same way the pen drive does:
// days, times opened, active minutes and minutes per screen. Never business data, never a picture of the screen.
// Each browser counts for itself and sends its last few days to /api/usage; the server adds the browsers up, so
// sending the same days again (a lost answer, two tabs) never counts twice.

import { USAGE_WEB_DAYS, type UsageLog } from "./usage";
import { addMinute, everyActiveMinute, usageStore } from "./usage-log";

const SEND_MS = 5 * 60e3;
/** Back after half an hour away counts as opening it again; refreshing the page does not. */
const NEW_OPEN_MS = 30 * 60e3;

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

/** A random name for this browser, so its numbers are not mixed with another computer's. */
function browserId() {
  const old = get("k360-web-dev");
  if (old && /^[a-z0-9]{8,24}$/.test(old)) return old;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
  set("k360-web-dev", id);
  return id;
}

/** Counts while the signed-in company's workspace is open. Kept per company: one browser may sign in to several. */
export function trackWebUse(org: string): () => void {
  if (typeof window === "undefined") return () => {};
  const key = `k360-web-usage-${org}`;
  const store = usageStore(key, USAGE_WEB_DAYS, "Asia/Kolkata");
  let unsent = true, busy = false, stopped = false;

  const used = () => {
    const away = Date.now() - (Number(get(`${key}-at`)) || 0);
    if (away > NEW_OPEN_MS) store.bump((d) => { d.o += 1; });
    set(`${key}-at`, String(Date.now()));
    unsent = true;
  };
  const send = async () => {
    if (!unsent || busy || stopped) return;
    const usage: UsageLog = store.read();
    if (!Object.keys(usage.d).length) return;
    busy = true; unsent = false;
    try {
      const r = await fetch("/api/usage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dev: browserId(), usage }), keepalive: true });
      if (!r.ok) unsent = true;
    } catch { unsent = true; } finally { busy = false; }
  };

  if (document.visibilityState === "visible") used();
  const stopMinutes = everyActiveMinute(() => { used(); store.bump(addMinute); });
  const first = setTimeout(send, 8e3);
  const t = setInterval(send, SEND_MS);
  const onHide = () => { if (document.visibilityState === "hidden") send(); };
  document.addEventListener("visibilitychange", onHide);
  return () => { stopped = true; stopMinutes(); clearTimeout(first); clearInterval(t); document.removeEventListener("visibilitychange", onHide); };
}
