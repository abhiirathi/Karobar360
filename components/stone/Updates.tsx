"use client";
import { useCallback, useEffect, useState } from "react";
import { Download, FileUp, RefreshCw, RotateCcw } from "lucide-react";
import type { UpdateProgress } from "@/lib/license-offline";
import { BUILD_ID, BUILD_NO, buildLabel, versionLabel } from "@/lib/build";
import { Note, Section } from "./ui";

type Info = { current: string; latest: { version: string; notes: string; size: number } | null; newer: boolean; installed: string | null; error?: string };
const updater = () => (typeof window !== "undefined" ? window.k360Desktop?.update : undefined);
const SKIP = "k360-update-later";

/**
 * Pen drive EXE: is a newer version out? Checked when the app opens (and every 6 hours), only when online.
 * Anyone using the app may update; the update never touches the data (the drive backs it up first).
 */
export function useUpdates() {
  const u = updater();
  const [info, setInfo] = useState<Info | null>(null);
  const [prog, setProg] = useState<UpdateProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const check = useCallback(async () => {
    if (!u) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) { setInfo((i) => i ?? { current: window.k360Desktop?.version ?? "", latest: null, newer: false, installed: null, error: "offline" }); return; }
    const r = await u.info().catch(() => null);
    if (r?.ok) setInfo({ current: r.current ?? "", latest: r.latest ?? null, newer: !!r.newer, installed: r.installed ?? null });
    else setInfo((i) => ({ current: window.k360Desktop?.version ?? "", latest: i?.latest ?? null, newer: i?.newer ?? false, installed: i?.installed ?? null, error: r?.error ?? "Could not check for updates." }));
  }, [u]);
  useEffect(() => {
    if (!u) return;
    const stop = u.onProgress((p) => { setProg(p); if (p.step === "done") setInfo((i) => (i ? { ...i, installed: p.version ?? i.installed, newer: false } : i)); });
    check();
    const t = setInterval(check, 6 * 3600e3);
    return () => { stop(); clearInterval(t); };
  }, [u, check]);
  const run = async (how: "online" | "file") => {
    if (!u || busy) return;
    setBusy(true); setProg(null);
    const r = await (how === "online" ? u.online() : u.fromFile()).catch((e) => ({ ok: false, error: String(e) }));
    setBusy(false);
    if (!r.ok && !("canceled" in r && r.canceled)) setProg({ step: "error", text: r.error ?? "The update did not install." });
  };
  return { on: !!u, info, prog, busy, check, online: () => run("online"), fromFile: () => run("file"), restart: () => u?.restart() };
}
export type Updates = ReturnType<typeof useUpdates>;

/** A line on top of every page when a newer version is out. "Later" hides it until the next version. */
export function UpdateBanner({ up, onOpen }: { up: Updates; onOpen: () => void }) {
  const [later, setLater] = useState<string | null>(null);
  useEffect(() => { try { setLater(localStorage.getItem(SKIP)); } catch {} }, []);
  const i = up.info;
  if (!up.on || !i) return null;
  if (i.installed && up.prog?.step === "done") {
    return (
      <div className="no-print mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-accent-soft px-4 py-3 text-[0.9rem]">
        <span className="min-w-[220px] flex-1"><b>Version {i.installed} is installed.</b> Restart Sankhya OS to use it. Your data stays as it is.</span>
        <button className="btn btn-primary btn-sm" onClick={up.restart}><RotateCcw size={14} />Restart now</button>
      </div>
    );
  }
  if (!i.newer || !i.latest || later === i.latest.version) return null;
  return (
    <div className="no-print mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-accent-soft px-4 py-3 text-[0.9rem]">
      <span className="min-w-[220px] flex-1"><b>Version {i.latest.version} is available.</b> {i.latest.notes || "A newer Sankhya OS."} Your data stays as it is.</span>
      <button className="btn btn-primary btn-sm" onClick={onOpen}><Download size={14} />Update</button>
      <button className="btn btn-quiet btn-sm" onClick={() => { try { localStorage.setItem(SKIP, i.latest!.version); } catch {} setLater(i.latest!.version); }}>Later</button>
    </div>
  );
}

/** Settings → Updates: the version on this drive, the newest one, and both ways to update. */
export function UpdatesSection({ up }: { up: Updates }) {
  if (!up.on) return null;
  const i = up.info;
  const p = up.prog;
  const pct = (p?.step === "download" || p?.step === "unpack") && p.total ? Math.min(100, Math.round(((p.got ?? 0) / p.total) * 100)) : null;
  const left = p?.left == null ? null : p.left < 60 ? "less than a minute left" : `about ${Math.round(p.left / 60)} min left`;
  return (
    <Section title="Updates">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-surface px-4 py-3">
        <div className="min-w-[200px] flex-1">
          <div className="text-[0.84rem] text-ink-3">This pen drive</div>
          <div className="num text-[1.05rem] font-semibold">Version {i?.current || window.k360Desktop?.version || "—"}</div>
        </div>
        <div className="text-[0.88rem] text-ink-2">
          {!i ? "Checking for updates…"
            : i.installed ? <>Version <b className="num">{i.installed}</b> is installed: restart to use it.</>
            : i.newer && i.latest ? <>Version <b className="num text-ink">{i.latest.version}</b> is available{i.latest.size ? ` (${Math.round(i.latest.size / 1e6)} MB)` : ""}{i.latest.notes ? `: ${i.latest.notes}` : ""}</>
            : i.error === "offline" ? "No internet: connect to check for updates, or use an update file."
            : i.error ? i.error
            : "You have the newest version."}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {i?.installed
          ? <button className="btn btn-primary" onClick={up.restart}><RotateCcw size={15} />Restart now</button>
          : <button className="btn btn-primary" disabled={up.busy || !i?.newer} onClick={up.online}><Download size={15} />{i?.newer && i.latest ? `Update to ${i.latest.version}` : "Update now"}</button>}
        <button className="btn btn-quiet" disabled={up.busy} onClick={up.fromFile}><FileUp size={15} />Update from file</button>
        <button className="btn btn-quiet" disabled={up.busy} onClick={up.check}><RefreshCw size={15} />Check again</button>
      </div>
      {p && p.step !== "done" && (
        <div className="mt-3">
          {p.step === "error" ? <Note tone="neg">{p.text}</Note> : (
            <div className="rounded-2xl bg-surface px-4 py-3 text-[0.88rem]">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span>{p.n && p.of ? <span className="text-ink-3">Step {p.n} of {p.of} · </span> : null}{p.text}{pct !== null ? ` ${pct}%` : ""}</span>
                {left && <span className="num ml-auto text-ink-2">{left}</span>}
              </div>
              {p.step === "unpack" && <div className="mt-1 text-[0.8rem] text-ink-3">Keep the pen drive in and Sankhya OS open until it says installed.</div>}
              {pct !== null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-accent transition-[width]" style={{ width: `${pct}%` }} /></div>}
            </div>
          )}
        </div>
      )}
      <p className="mt-2 text-[0.8rem] text-ink-3">Only the program changes; your data is backed up first and stays. No internet? Use Update from file.</p>
    </Section>
  );
}

// ─── Website and installed app (Windows, Mac, phones): a newer version is live ───────────────────────────────
// Pages come from the server, but an open window keeps the version it loaded. Checked on opening, every 30 minutes,
// when the window comes back to the front and when the internet returns. Updating reloads the window; data is on
// the server, so nothing is lost except a form not yet saved.

type Live = { id: string; at: string; no?: string };
const WEB_SKIP = "k360-web-update-later";

export function useWebUpdates(on: boolean) {
  const [live, setLive] = useState<Live | null>(null);
  const [state, setState] = useState<"idle" | "checking" | "error">("idle");
  const check = useCallback(async () => {
    if (!on) return;
    setState("checking");
    try {
      const r = await fetch(`/api/version?t=${Date.now()}`, { cache: "no-store" });
      const j = (await r.json()) as Partial<Live>;
      if (!r.ok || !j.id) throw new Error();
      setLive({ id: j.id, at: j.at ?? "", no: j.no ?? "" });
      setState("idle");
    } catch { setState("error"); }
  }, [on]);
  useEffect(() => {
    if (!on) return;
    check();
    const t = setInterval(check, 30 * 60e3);
    const vis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("online", check);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); window.removeEventListener("online", check); };
  }, [on, check]);
  const newer = !!live && !!BUILD_ID && !BUILD_ID.startsWith("local-") && live.id !== BUILD_ID;
  const apply = async () => {
    try { await (await navigator.serviceWorker?.getRegistration())?.update(); } catch {}
    window.location.reload();
  };
  return { on, live, newer, state, check, apply };
}
export type WebUpdates = ReturnType<typeof useWebUpdates>;

/** A line on top of every page when a newer version is live. "Later" hides it until the next one. */
export function WebUpdateBanner({ web }: { web: WebUpdates }) {
  const [later, setLater] = useState<string | null>(null);
  useEffect(() => { try { setLater(localStorage.getItem(WEB_SKIP)); } catch {} }, []);
  if (!web.on || !web.newer || !web.live || later === web.live.id) return null;
  return (
    <div className="no-print mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-accent-soft px-4 py-3 text-[0.9rem]">
      <span className="min-w-[220px] flex-1"><b>A new version of Sankhya OS is ready.</b> Save what you are typing, then update. Your data stays as it is.</span>
      <button className="btn btn-primary btn-sm" onClick={web.apply}><RefreshCw size={14} />Update now</button>
      <button className="btn btn-quiet btn-sm" onClick={() => { try { localStorage.setItem(WEB_SKIP, web.live!.id); } catch {} setLater(web.live!.id); }}>Later</button>
    </div>
  );
}

/** Settings → Updates for the website and the installed app. */
export function WebUpdatesSection({ web }: { web: WebUpdates }) {
  if (!web.on) return null;
  return (
    <Section title="Updates">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-surface px-4 py-3">
        <div className="min-w-[200px] flex-1">
          <div className="text-[0.84rem] text-ink-3">This app</div>
          <div className="num text-[1.05rem] font-semibold">Version {versionLabel()}</div>
          {BUILD_NO && <div className="num text-[0.8rem] text-ink-3">{buildLabel()}</div>}
        </div>
        <div className="text-[0.88rem] text-ink-2">
          {web.state === "checking" && !web.live ? "Checking for updates…"
            : web.newer && web.live ? <>Version <b className="num text-ink">{versionLabel(web.live.id, web.live.at, web.live.no)}</b> is ready.</>
            : web.state === "error" ? "Could not check. Check the internet connection."
            : "You have the newest version."}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={!web.newer} onClick={web.apply}><Download size={15} />Update now</button>
        <button className="btn btn-quiet" disabled={web.state === "checking"} onClick={web.check}><RefreshCw size={15} />Check for updates</button>
      </div>
      <p className="mt-2 text-[0.8rem] text-ink-3">The Windows and Mac apps and the website update together. Updating reloads the window; your data is kept.</p>
    </Section>
  );
}
