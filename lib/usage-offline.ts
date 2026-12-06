// Records how the pen drive edition is used, on the drive itself, so it is counted even with no internet.
// It lives in the window's storage, which the desktop shell writes into the drive's data folder. The log goes to
// Sankhya OS with the next online licence check (lib/license-offline.ts). Only dates, counts and screen names.

import { USAGE_KEEP_DAYS, cleanUsage, dayKey, screenKey, type UsageLog } from "./usage";

const KEY = "k360-pd-usage";
/** A minute counts as used when someone touched the mouse or keyboard in the last 5 minutes. */
const IDLE_MS = 5 * 60e3;

function read(): UsageLog {
  try { return cleanUsage(JSON.parse(localStorage.getItem(KEY) || "null"), USAGE_KEEP_DAYS) ?? { v: 1, d: {} }; } catch { return { v: 1, d: {} }; }
}
function write(log: UsageLog) {
  try { localStorage.setItem(KEY, JSON.stringify(log)); } catch {}
}
function bump(fn: (day: UsageLog["d"][string]) => void) {
  const log = read();
  const k = dayKey(new Date());
  const day = (log.d[k] ??= { o: 0, m: 0 });
  fn(day);
  write(cleanUsage(log, USAGE_KEEP_DAYS) ?? log);
}
const screen = () => { const p = new URLSearchParams(window.location.search); return screenKey(p.get("v"), p.get("t")); };

let opened = false;

export const usageLog = {
  /** Counts this opening, then active minutes per screen until stopped. Returns the stop function. */
  start(): () => void {
    if (typeof window === "undefined") return () => {};
    if (!opened) { opened = true; bump((d) => { d.o += 1; }); }
    let last = Date.now();
    const seen = () => { last = Date.now(); };
    const evs = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, seen, { passive: true }));
    const t = setInterval(() => {
      if (document.visibilityState !== "visible" || Date.now() - last > IDLE_MS) return;
      const s = screen();
      bump((d) => { d.m += 1; d.s = { ...(d.s ?? {}), [s]: (d.s?.[s] ?? 0) + 1 }; });
    }, 60e3);
    return () => { clearInterval(t); evs.forEach((e) => window.removeEventListener(e, seen)); };
  },
  /** What goes with the next licence check; null when nothing is recorded yet. */
  payload(): UsageLog | null {
    if (typeof window === "undefined") return null;
    const log = read();
    return Object.keys(log.d).length ? log : null;
  },
};
