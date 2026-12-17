"use client";
// Drafts of half-filled forms (a new purchase, sale or slab purchase), kept in this browser (on the pen drive in the
// desktop app) so nothing typed is lost when you go to another screen or close the app. A draft is saved as you type,
// shown on every screen in a bar with Continue and Discard, and removed when the form is saved or cancelled.
// Each company has its own drafts: the key includes the account's company (or the edition), so a shared computer
// never shows one company's draft to another.
import { useEffect, useRef, useState } from "react";
import type { View } from "@/components/stone/StoneApp";

export type DraftMeta = { label: string; detail?: string; view: View; sub: string };
type Stored<T> = DraftMeta & { at: number; value: T };

const PREFIX = "k360:draft:";
const EVENT = "k360-drafts";
const active = new Set<string>(); // drafts whose form is open right now: the bar leaves them out

const ping = () => { try { window.dispatchEvent(new Event(EVENT)); } catch {} };

/** The part of the key that keeps companies apart: the signed-in company, or the edition (pen drive, demo). */
/** Unsaved forms are kept per person: someone else signing in on the same computer or pen drive does not see them. */
export const draftScope = (mode: string, me?: { id: string; orgId: string; isOwner: boolean } | null) => `${mode}:${me?.orgId || "local"}${me && !me.isOwner ? `:${me.id}` : ""}`;

export function readDraft<T>(key: string | null): T | null {
  if (!key) return null;
  try { const s = localStorage.getItem(PREFIX + key); return s ? (JSON.parse(s) as Stored<T>).value : null; } catch { return null; }
}

export function saveDraft<T>(key: string, meta: DraftMeta, value: T) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify({ ...meta, at: Date.now(), value } satisfies Stored<T>)); ping(); } catch { /* storage full or blocked: the form still works */ }
}

export function clearDraft(key: string | null) {
  if (!key) return;
  try { localStorage.removeItem(PREFIX + key); ping(); } catch {}
}

export type DraftItem = DraftMeta & { key: string; at: number };

/** This company's drafts, newest first, leaving out any whose form is open. */
export function listDrafts(scope: string): DraftItem[] {
  const out: DraftItem[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(PREFIX + scope + ":")) continue;
      const key = k.slice(PREFIX.length);
      if (active.has(key)) continue;
      try { const d = JSON.parse(localStorage.getItem(k) || "") as Stored<unknown>; out.push({ key, label: d.label, detail: d.detail, view: d.view, sub: d.sub, at: d.at }); } catch {}
    }
  } catch {}
  return out.sort((a, b) => b.at - a.at);
}

/** Re-reads the list whenever a draft is saved, cleared, or a form opens or closes. */
export function useDrafts(scope: string) {
  const [list, setList] = useState<DraftItem[]>([]);
  useEffect(() => {
    const load = () => setList(listDrafts(scope));
    load();
    window.addEventListener(EVENT, load);
    window.addEventListener("storage", load);
    return () => { window.removeEventListener(EVENT, load); window.removeEventListener("storage", load); };
  }, [scope]);
  return list;
}

/**
 * Keeps a form's draft: saves `value` whenever it changes after the form opened (opening alone saves nothing),
 * and hides the draft from the bar while the form is open. Pass a null key for forms that edit a saved record.
 * Returns `discard`, for Save and Cancel: it removes the draft and stops saving.
 */
export function useDraftSaver<T>(key: string | null, meta: DraftMeta, value: T) {
  const first = useRef(true);
  const done = useRef(false);
  const json = JSON.stringify(value);
  useEffect(() => {
    if (!key) return;
    active.add(key); ping();
    return () => { active.delete(key); ping(); };
  }, [key]);
  useEffect(() => {
    if (!key || done.current) return;
    if (first.current) { first.current = false; return; }
    saveDraft(key, meta, value);
  }, [key, json]); // eslint-disable-line react-hooks/exhaustive-deps
  return () => { done.current = true; clearDraft(key); };
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function ago(at: number) {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d > 1 ? "s" : ""} ago`;
}
