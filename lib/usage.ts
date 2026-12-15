// Usage log of the pen drive edition: which days Sankhya OS was opened, active minutes, and minutes per screen.
// Only counts, dates and screen names; never business data. The drive keeps it, also offline, and sends it with
// every licence check it makes while online (open, every few minutes in use, every hour, and when the internet comes back). The server
// merges what it gets, so a log sent twice, or a week of offline days sent at once, adds up correctly.

/** One day on the drive: times opened, active minutes (someone used it in the last 5 minutes), minutes per screen. */
export type UsageDay = { o: number; m: number; s?: Record<string, number> };
export type UsageLog = { v: 1; d: Record<string, UsageDay> };

/** Days the drive keeps; the server keeps more. */
export const USAGE_KEEP_DAYS = 120;
export const USAGE_SERVER_DAYS = 400;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SCREEN_RE = /^[a-z0-9][a-z0-9_\-/]{0,39}$/;
const int = (x: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(x) || 0)));

/** A screen key from the app's address (?v=inventory&t=blocks → "inventory/blocks"). */
export function screenKey(v: string | null, t: string | null) {
  const part = (s: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 19);
  const a = part(v) || "overview", b = part(t);
  return b ? `${a}/${b}` : a;
}

/** "2026-12-06" for a moment, in a time zone (default: this computer's). */
export function dayKey(t: Date, timeZone?: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(t).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Keeps only well-formed days and sensible numbers; anything else is dropped. */
export function cleanUsage(x: unknown, keep = USAGE_SERVER_DAYS): UsageLog | null {
  const d0 = (x as { d?: unknown } | null)?.d;
  if (!d0 || typeof d0 !== "object") return null;
  const d: UsageLog["d"] = {};
  for (const [k, v] of Object.entries(d0 as Record<string, unknown>)) {
    if (!DAY_RE.test(k) || !v || typeof v !== "object") continue;
    const day = v as { o?: unknown; m?: unknown; s?: unknown };
    const s: Record<string, number> = {};
    if (day.s && typeof day.s === "object") {
      for (const [sk, sv] of Object.entries(day.s as Record<string, unknown>).slice(0, 40)) if (SCREEN_RE.test(sk)) { const n = int(sv, 1440); if (n) s[sk] = n; }
    }
    const o = int(day.o, 500), m = int(day.m, 1440);
    if (o || m) d[k] = { o, m, ...(Object.keys(s).length ? { s } : {}) };
  }
  return trimUsage({ v: 1, d }, keep);
}

/** Latest days only. */
export function trimUsage(log: UsageLog, keep: number): UsageLog {
  const days = Object.keys(log.d).sort().slice(-keep);
  return { v: 1, d: Object.fromEntries(days.map((k) => [k, log.d[k]])) };
}

/** The drive's counts only grow during a day, so the larger of two numbers is the right one. */
export function mergeUsage(a: UsageLog | null, b: UsageLog | null): UsageLog {
  const d: UsageLog["d"] = { ...(a?.d ?? {}) };
  for (const [k, y] of Object.entries(b?.d ?? {})) {
    const x = d[k];
    if (!x) { d[k] = y; continue; }
    const s: Record<string, number> = { ...(x.s ?? {}) };
    for (const [sk, sv] of Object.entries(y.s ?? {})) s[sk] = Math.max(s[sk] ?? 0, sv);
    d[k] = { o: Math.max(x.o, y.o), m: Math.max(x.m, y.m), ...(Object.keys(s).length ? { s } : {}) };
  }
  return { v: 1, d };
}

export type UsageSummary = {
  window: number; daysUsed: number; minutes: number; opens: number; lastDay: string | null;
  strip: { day: string; m: number; o: number }[]; top: [string, number][];
};

/** The last `window` days up to today (in India), for /admin. */
export function summarize(log: UsageLog | null | undefined, window = 14, now = new Date()): UsageSummary {
  const strip: UsageSummary["strip"] = [];
  const screens: Record<string, number> = {};
  for (let i = window - 1; i >= 0; i--) {
    const day = dayKey(new Date(now.getTime() - i * 864e5), "Asia/Kolkata");
    const x = log?.d?.[day];
    strip.push({ day, m: x?.m ?? 0, o: x?.o ?? 0 });
    for (const [k, v] of Object.entries(x?.s ?? {})) screens[k] = (screens[k] ?? 0) + v;
  }
  const used = Object.keys(log?.d ?? {}).filter((k) => (log!.d[k].o || log!.d[k].m)).sort();
  return {
    window,
    daysUsed: strip.filter((x) => x.o || x.m).length,
    minutes: strip.reduce((t, x) => t + x.m, 0),
    opens: strip.reduce((t, x) => t + x.o, 0),
    lastDay: used.at(-1) ?? null,
    strip,
    top: Object.entries(screens).sort((p, q) => q[1] - p[1]),
  };
}

/** "3 h 20 min", "45 min". */
export const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}` : `${min} min`);
