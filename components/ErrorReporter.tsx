"use client";
import { useEffect } from "react";
import { K360_API } from "@/lib/contact";
import { versionNo } from "@/lib/build";

// Sends crashes in the browser to the error log (/api/errors → /admin → Errors). Only the error and the screen it
// happened on, never business records. On a pen drive without internet they wait on the drive and go with the next
// online moment. At most 10 per page load.
const KEY = "sankhya.errors.queue";
const DESKTOP = !!process.env.NEXT_PUBLIC_K360_DESKTOP;
const ENDPOINT = DESKTOP ? `${K360_API}/api/errors` : "/api/errors";
type Rep = { source: "web" | "pendrive"; message: string; stack?: string; url: string; version: string; at: string };

let sent = 0;
const seen = new Set<string>();
const queue = (): Rep[] => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const keep = (q: Rep[]) => { try { localStorage.setItem(KEY, JSON.stringify(q.slice(-20))); } catch {} };

async function flush() {
  const q = queue();
  if (!q.length || !navigator.onLine) return;
  try {
    const r = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(q.slice(0, 10)), keepalive: true });
    if (r.ok || r.status === 429 || r.status === 400) keep(q.slice(10));
  } catch { /* offline: try later */ }
}

export function reportError(err: unknown, where?: string) {
  if (sent >= 10) return;
  const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : (() => { try { return JSON.stringify(err); } catch { return String(err); } })());
  const key = `${e.message}|${(e.stack ?? "").split("\n")[1] ?? ""}`;
  if (seen.has(key)) return;
  seen.add(key); sent++;
  const path = typeof location !== "undefined" ? `${location.pathname}${location.search.replace(/token=[^&]+/g, "token=…")}` : "";
  keep([...queue(), { source: DESKTOP ? "pendrive" : "web", message: `${where ? `[${where}] ` : ""}${e.message || e.name}`.slice(0, 1000), stack: e.stack?.slice(0, 6000), url: path, version: versionNo() || "", at: new Date().toISOString() }]);
  void flush();
}

export default function ErrorReporter() {
  useEffect(() => {
    const onErr = (ev: ErrorEvent) => reportError(ev.error ?? ev.message);
    const onRej = (ev: PromiseRejectionEvent) => reportError(ev.reason, "unhandled");
    window.addEventListener("error", onErr);
    window.addEventListener("unhandledrejection", onRej);
    window.addEventListener("online", flush);
    void flush();
    return () => { window.removeEventListener("error", onErr); window.removeEventListener("unhandledrejection", onRej); window.removeEventListener("online", flush); };
  }, []);
  return null;
}
