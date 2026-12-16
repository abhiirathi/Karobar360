// Usage log of the pen drive edition and of company accounts on the web: which days Sankhya OS was opened, active minutes, and minutes per screen.
// Only counts, dates and screen names; never business data. The drive keeps it, also offline, and sends it with
// every licence check it makes while online (open, every few minutes in use, every hour, and when the internet comes back). The server
// merges what it gets, so a log sent twice, or a week of offline days sent at once, adds up correctly.
// Company accounts are used from many browsers at once: see WebUsage below.

/** One day on the drive: times opened, active minutes (someone used it in the last 5 minutes), minutes per screen. */
export type UsageDay = { o: number; m: number; s?: Record<string, number> };
export type UsageLog = { v: 1; d: Record<string, UsageDay> };

/** Days the drive keeps; the server keeps more. */
export const USAGE_KEEP_DAYS = 120;
export const USAGE_SERVER_DAYS = 400;
/** Days a browser keeps and sends again for a company account. */
export const USAGE_WEB_DAYS = 8;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SCREEN_RE = /^[a-z0-9][a-z0-9_\-/]{0,39}$/;
const int = (x: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(x) || 0)));

/** A screen key from the app's address (?v=inventory&t=blocks → "inventory/blocks"). What follows a ":" is the record that is open, not a screen. */
export function screenKey(v: string | null, t: string | null) {
  const part = (s: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 19);
  const a = part(v) || "overview", b = part((t ?? "").split(":")[0]);
  return b ? `${a}/${b}` : a;
}

/** "2026-12-06" for a moment, in a time zone (default: this computer's). */
export function dayKey(t: Date, timeZone?: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(t).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** Keeps only well-formed days and sensible numbers; anything else is dropped. maxMin: most minutes in a day, more than 1440 when several people are added up. */
export function cleanUsage(x: unknown, keep = USAGE_SERVER_DAYS, maxMin = 1440): UsageLog | null {
  const d0 = (x as { d?: unknown } | null)?.d;
  if (!d0 || typeof d0 !== "object") return null;
  const d: UsageLog["d"] = {};
  for (const [k, v] of Object.entries(d0 as Record<string, unknown>)) {
    if (!DAY_RE.test(k) || !v || typeof v !== "object") continue;
    const day = v as { o?: unknown; m?: unknown; s?: unknown };
    const s: Record<string, number> = {};
    if (day.s && typeof day.s === "object") {
      for (const [sk, sv] of Object.entries(day.s as Record<string, unknown>).slice(0, 40)) if (SCREEN_RE.test(sk)) { const n = int(sv, maxMin); if (n) s[sk] = n; }
    }
    const o = int(day.o, Math.max(500, maxMin / 3)), m = int(day.m, maxMin);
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

// ─── Company accounts on the web: several people and browsers at once ───

/**
 * What the server keeps for a company account: `by` has the recent days of each browser on its own, `d` the older days
 * already added up. A browser sends its last days again each time, and the larger number wins within that browser, so
 * nothing is counted twice and two people working at the same time both count.
 */
export type WebUsage = UsageLog & { by?: Record<string, UsageLog["d"]> };
const ADDED = 1440 * 60; // up to 60 browsers a day
const MAX_BROWSERS = 60;

const addDays = (a: UsageLog["d"], b: UsageLog["d"]) => {
  const d = { ...a };
  for (const [k, y] of Object.entries(b)) {
    const x = d[k];
    if (!x) { d[k] = y; continue; }
    const s: Record<string, number> = { ...(x.s ?? {}) };
    for (const [sk, sv] of Object.entries(y.s ?? {})) s[sk] = (s[sk] ?? 0) + sv;
    d[k] = { o: x.o + y.o, m: x.m + y.m, ...(Object.keys(s).length ? { s } : {}) };
  }
  return d;
};
const browsers = (x: unknown) => {
  const by = (x as { by?: unknown } | null)?.by;
  return by && typeof by === "object" ? Object.entries(by as Record<string, unknown>).map(([k, d]) => [k, cleanUsage({ d })?.d ?? {}] as const) : [];
};

/** Everyone in the company added up. A pen drive's log comes back as it is. Null when there is none. */
export function totalUsage(x: unknown): UsageLog | null {
  const by = browsers(x);
  const base = cleanUsage(x, USAGE_SERVER_DAYS, ADDED);
  if (!base && !by.length) return null;
  return trimUsage({ v: 1, d: by.reduce((d, [, b]) => addDays(d, b), base?.d ?? {}) }, USAGE_SERVER_DAYS);
}

/** Puts what one browser sent into the company's log, and adds up days no browser sends any more. */
export function addWebUsage(stored: unknown, dev: string, incoming: UsageLog, now = new Date()): WebUsage {
  const day = (n: number) => dayKey(new Date(now.getTime() + n * 864e5), "Asia/Kolkata");
  const oldest = day(-USAGE_WEB_DAYS), tomorrow = day(1), closed = day(-USAGE_WEB_DAYS - 3);
  // A browser with a wrong clock can't write into days long past or still to come.
  const fresh = Object.fromEntries(Object.entries(incoming.d).filter(([k]) => k >= oldest && k <= tomorrow));
  const by = new Map(browsers(stored));
  if (by.has(dev) || by.size < MAX_BROWSERS) by.set(dev, mergeUsage({ v: 1, d: by.get(dev) ?? {} }, { v: 1, d: fresh }).d);
  let d = cleanUsage(stored, USAGE_SERVER_DAYS, ADDED)?.d ?? {};
  const keep: NonNullable<WebUsage["by"]> = {};
  for (const [k, days] of by) {
    const all = Object.entries(days);
    d = addDays(d, Object.fromEntries(all.filter(([x]) => x < closed)));
    const open = all.filter(([x]) => x >= closed);
    if (open.length) keep[k] = Object.fromEntries(open);
  }
  return { ...trimUsage({ v: 1, d }, USAGE_SERVER_DAYS), by: keep };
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
