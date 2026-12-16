// The counting shared by the pen drive (lib/usage-offline.ts) and company accounts on the web (lib/usage-web.ts):
// a small log in the browser's storage, and one tick for every minute someone is really using the page.

import { cleanUsage, dayKey, screenKey, type UsageLog } from "./usage";

/** A minute counts as used when someone touched the mouse or keyboard in the last 5 minutes. */
const IDLE_MS = 5 * 60e3;

/** A usage log kept under one storage key. */
export function usageStore(key: string, keepDays: number, timeZone?: string) {
  const read = (): UsageLog => {
    try { return cleanUsage(JSON.parse(localStorage.getItem(key) || "null"), keepDays) ?? { v: 1, d: {} }; } catch { return { v: 1, d: {} }; }
  };
  return {
    read,
    bump(fn: (day: UsageLog["d"][string]) => void) {
      const log = read();
      fn((log.d[dayKey(new Date(), timeZone)] ??= { o: 0, m: 0 }));
      try { localStorage.setItem(key, JSON.stringify(cleanUsage(log, keepDays) ?? log)); } catch {}
    },
  };
}

/** Adds one active minute on the screen that is open now. */
export function addMinute(d: UsageLog["d"][string]) {
  const p = new URLSearchParams(window.location.search);
  const s = screenKey(p.get("v"), p.get("t"));
  d.m += 1;
  d.s = { ...(d.s ?? {}), [s]: (d.s?.[s] ?? 0) + 1 };
}

/** Calls onMinute for every minute the page is in front and in use. Returns the stop function. */
export function everyActiveMinute(onMinute: () => void): () => void {
  let last = Date.now();
  const seen = () => { last = Date.now(); };
  const evs = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
  evs.forEach((e) => window.addEventListener(e, seen, { passive: true }));
  const t = setInterval(() => {
    if (document.visibilityState !== "visible" || Date.now() - last > IDLE_MS) return;
    onMinute();
  }, 60e3);
  return () => { clearInterval(t); evs.forEach((e) => window.removeEventListener(e, seen)); };
}
